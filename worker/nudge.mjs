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
// sender only delivers to the account's address; hosts need our own domain verified in Resend, then MAIL_DOMAIN).
// The sender (Yohann, 2 Dec 2026): info@ the product's own domain, under the product's name, once the branding
// conversation has chosen them: BRAND_NAME and MAIL_DOMAIN, nothing in the code to change.
//   node worker/nudge.mjs                     dry run: prints who would get what, sends nothing, writes nothing
//   node worker/nudge.mjs --send              sends and records (the timer)
//   node worker/nudge.mjs --preview [lang]    the four emails with a made-up house, to REPORT_EMAIL only (ca, es, fr, en)
// Settings (the worker's env file): RESEND_API_KEY, REPORT_EMAIL, NUDGE_LIVE, BRAND_NAME (default Guest Guide Maker: the name
// in the emails and as sender), MAIL_DOMAIN (the sender is then BRAND_NAME <info@MAIL_DOMAIN>, and replies go there too;
// without it Resend's own sender), NUDGE_FROM and NUDGE_REPLY_TO (to override either), MAKER_URL (default
// https://porta-guides.netlify.app).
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
// Spanish and Catalan say tú, French vous, as the maker does.
const W = {
  en: {
    r1s: '{house}: {n} steps to finish your guide', r1s0: '{house}: your guide is ready to publish', r2s: '{house}: your guests\' guide is waiting', r3s: 'Last reminder: your guide for {house}', lives: 'Your guide for {house} is live',
    r1h: 'Your guide is almost ready', r2h: 'Your guests\' guide is waiting', r3h: 'Your guide is still here', liveh: '{house} is live!',
    r1l: 'It is saved in your account. What is left are the answers only you know.', r2l: 'Pick up where you left off. Next: {first}.', r3l: 'This is our last reminder. Your draft stays in your account: finish it whenever you like.',
    zl: 'Everything is filled in. One step left: publish it, then share the link with your guests.', livel: 'Everything your guests need, in one link. Share it before they arrive.',
    prog: '{d} of {t} steps done', doneN: '{d} steps done', next: 'Next', publish: 'Publish', quick: 'A minute or two a step. Everything else is filled in for you.',
    btn: 'Finish my guide', pbtn: 'Publish my guide', lbtn: 'Open my guide', addr: 'Your guide’s address',
    tips: ['Add the link to your check-in message.', 'Send it as soon as guests book, so they can plan their stay.', 'Change anything in the maker, then publish again.'],
    foot: 'You get this email because you made a guest guide with {brand}.', stop: 'No more emails like this', house: 'your house',
  },
  es: {
    r1s: '{house}: {n} pasos para terminar tu guía', r1s0: '{house}: tu guía está lista para publicar', r2s: '{house}: la guía de tus huéspedes te espera', r3s: 'Último aviso: tu guía de {house}', lives: '¡Tu guía de {house} ya está publicada!',
    r1h: 'Tu guía está casi lista', r2h: 'La guía de tus huéspedes te espera', r3h: 'Tu guía sigue aquí', liveh: '¡{house} ya está en línea!',
    r1l: 'Está guardada en tu cuenta. Solo faltan las respuestas que solo tú sabes.', r2l: 'Sigue donde lo dejaste. Siguiente: {first}.', r3l: 'Es nuestro último aviso. Tu borrador se queda en tu cuenta: termínalo cuando quieras.',
    zl: 'Todo está rellenado. Solo falta publicarla y compartir el enlace con tus huéspedes.', livel: 'Todo lo que tus huéspedes necesitan, en un enlace. Compártelo antes de que lleguen.',
    prog: '{d} de {t} pasos hechos', doneN: '{d} pasos hechos', next: 'Siguiente', publish: 'Publicar', quick: 'Un minuto o dos por paso. Todo lo demás ya está rellenado.',
    btn: 'Terminar mi guía', pbtn: 'Publicar mi guía', lbtn: 'Abrir mi guía', addr: 'La dirección de tu guía',
    tips: ['Añade el enlace a tu mensaje de llegada.', 'Envíalo en cuanto reserven, así pueden planear su estancia.', 'Cambia lo que quieras en el editor y vuelve a publicar.'],
    foot: 'Recibes este correo porque has creado una guía para huéspedes con {brand}.', stop: 'No quiero más correos como este', house: 'tu casa',
  },
  ca: {
    r1s: '{house}: {n} passos per acabar la guia', r1s0: '{house}: la guia ja es pot publicar', r2s: '{house}: la guia dels teus hostes t’espera', r3s: 'Últim avís: la guia de {house}', lives: 'La guia de {house} ja està publicada!',
    r1h: 'La teva guia és gairebé a punt', r2h: 'La guia dels teus hostes t’espera', r3h: 'La teva guia continua aquí', liveh: '{house} ja és en línia!',
    r1l: 'Està desada al teu compte. Només falten les respostes que només saps tu.', r2l: 'Continua on ho vas deixar. Següent: {first}.', r3l: 'És el nostre últim avís. L’esborrany es queda al teu compte: acaba’l quan vulguis.',
    zl: 'Tot està emplenat. Només falta publicar-la i compartir l’enllaç amb els teus hostes.', livel: 'Tot el que els teus hostes necessiten, en un enllaç. Comparteix-lo abans que arribin.',
    prog: '{d} de {t} passos fets', doneN: '{d} passos fets', next: 'Següent', publish: 'Publicar', quick: 'Un minut o dos per pas. Tota la resta ja està emplenada.',
    btn: 'Acabar la meva guia', pbtn: 'Publicar la meva guia', lbtn: 'Obrir la meva guia', addr: 'L’adreça de la teva guia',
    tips: ['Afegeix l’enllaç al missatge d’arribada.', 'Envia’l tan bon punt reservin, així poden planificar l’estada.', 'Canvia el que vulguis a l’editor i torna a publicar.'],
    foot: 'Reps aquest correu perquè has creat una guia per a hostes amb {brand}.', stop: 'No vull més correus com aquest', house: 'casa teva',
  },
  fr: {
    r1s: '{house} : {n} étapes pour finir votre guide', r1s0: '{house} : votre guide est prêt à publier', r2s: '{house} : le guide de vos voyageurs vous attend', r3s: 'Dernier rappel : votre guide pour {house}', lives: 'Votre guide pour {house} est en ligne !',
    r1h: 'Votre guide est presque prêt', r2h: 'Le guide de vos voyageurs vous attend', r3h: 'Votre guide vous attend toujours', liveh: '{house} est en ligne !',
    r1l: 'Il est enregistré dans votre compte. Il ne reste que les réponses que vous seul connaissez.', r2l: 'Reprenez là où vous vous êtes arrêté. Ensuite : {first}.', r3l: 'C’est notre dernier rappel. Votre brouillon reste dans votre compte : finissez-le quand vous voulez.',
    zl: 'Tout est rempli. Il ne reste qu’à le publier, puis à partager le lien avec vos voyageurs.', livel: 'Tout ce dont vos voyageurs ont besoin, en un lien. Partagez-le avant leur arrivée.',
    prog: '{d} étapes sur {t} faites', doneN: '{d} étapes faites', next: 'Ensuite', publish: 'Publier', quick: 'Une minute ou deux par étape. Tout le reste est déjà rempli pour vous.',
    btn: 'Finir mon guide', pbtn: 'Publier mon guide', lbtn: 'Ouvrir mon guide', addr: 'L’adresse de votre guide',
    tips: ['Ajoutez le lien à votre message d’arrivée.', 'Envoyez-le dès la réservation, pour qu’ils préparent leur séjour.', 'Modifiez ce que vous voulez dans l’éditeur, puis publiez à nouveau.'],
    foot: 'Vous recevez cet e-mail parce que vous avez créé un guide pour vos voyageurs avec {brand}.', stop: 'Ne plus recevoir ces e-mails', house: 'votre logement',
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

// The look: the guides' own (paper, ink, the four primaries, Gloock titles and Jost text where the mail app loads them,
// else Georgia and Helvetica), in tables so every mail app lays it out the same. The coloured band takes the guide's own
// deep colour when it has one. No pictures: the covers are the listing site's, and a mail app may hide pictures.
const C = { paper: '#F3EEE3', ink: '#121212', blue: '#1D4FA0', red: '#D52B1E', yellow: '#F5C400', green: '#0E7C46', line: '#E4DCCB', muted: '#5A5A5A' };
const SERIF = `'Gloock',Georgia,'Times New Roman',serif`, SANS = `'Jost',Helvetica,Arial,sans-serif`;
const accentOf = g => { const w = (g.theme || {}).world; return w && typeof w === 'object' && /^#[0-9a-f]{6}$/i.test(w.deep || '') ? w.deep : C.blue; };
const band = accent => `<tr><td style="background:${accent};height:84px;padding:0;font-size:0;line-height:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom" style="height:84px;padding:0"><div style="width:70px;height:70px;background:${C.red};border-radius:0 70px 0 0"></div></td>
<td valign="bottom" style="padding:0 0 0 0" width="60"><div style="width:0;height:0;border-left:26px solid transparent;border-right:26px solid transparent;border-bottom:44px solid ${C.ink}"></div></td>
<td valign="top" align="right" style="padding:16px 28px 0 0"><div style="width:48px;height:48px;background:${C.yellow};border-radius:50%"></div></td>
</tr></table></td></tr>`;
const button = (href, label) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr>
<td align="center" bgcolor="${C.ink}" style="border-radius:999px;background:${C.ink}"><a href="${escH(href)}" style="display:block;padding:17px 24px;font-family:${SANS};font-size:18px;font-weight:600;line-height:22px;color:#ffffff;text-decoration:none;border-radius:999px">${escH(label)}&nbsp;&nbsp;&rarr;</a></td></tr></table>`;
const dot = (kind) => kind === 'done'
  ? `<div style="width:24px;height:24px;border-radius:50%;background:${C.green};color:#fff;font:700 14px/24px ${SANS};text-align:center">&#10003;</div>`
  : kind === 'next' ? `<div style="width:24px;height:24px;border-radius:50%;background:${C.yellow};color:${C.ink};font:700 14px/24px ${SANS};text-align:center">&rarr;</div>`
  : `<div style="width:20px;height:20px;border-radius:50%;border:2px solid ${C.ink}"></div>`;
const row = (kind, label, pill) => `<tr><td width="40" valign="middle" style="padding:11px 0;border-top:1.5px solid ${C.line}">${dot(kind)}</td>
<td valign="middle" style="padding:11px 0;border-top:1.5px solid ${C.line};font-family:${SANS};font-size:16px;line-height:22px;color:${kind === 'done' ? C.muted : C.ink};font-weight:${kind === 'next' ? 700 : 400}">${escH(label)}${pill ? `&nbsp;&nbsp;<span style="display:inline-block;background:${C.yellow};color:${C.ink};font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;border-radius:999px;vertical-align:1px">${escH(pill)}</span>` : ''}</td></tr>`;
const shape = i => [`<div style="width:12px;height:12px;border-radius:50%;background:${C.blue}"></div>`, `<div style="width:12px;height:12px;background:${C.red}"></div>`, `<div style="width:12px;height:12px;border-radius:0 12px 0 0;background:${C.yellow}"></div>`][i % 3];

// One email: { subject, text, html, lang }. maker: the maker's address; unsub: this account's unsubscribe link; brand: the
// product's name (BRAND_NAME, one place for the coming name).
export function compose(type, g, { maker, unsub, brand = 'Guest Guide Maker' }) {
  const a = g.answers || {}, l = lang(a), w = W[l];
  const left = stepsLeft(a).map(s => tr(s.title, l)), total = STEPS.length + 1, doneN = STEPS.length - left.length;
  const v = { house: String(a.guideName || '').trim() || w.house, n: left.length, first: left[0] || w.publish, url: `${maker}/g/${g.slug}`, d: doneN, t: total, brand };
  const col = l === 'fr' ? ' :' : ':', live = type === 'live';
  const subject = fill(live ? w.lives : type === 'r1' && !left.length ? w.r1s0 : w[type + 's'], v);
  const head = fill(live ? w.liveh : w[type + 'h'], v);
  const lead = fill(live ? w.livel : left.length ? w[type + 'l'] : w.zl, v);
  const btn = live ? w.lbtn : left.length ? w.btn : w.pbtn, link = live ? v.url : `${maker}/?lang=${l}`;
  const shown = v.url.replace(/^https?:\/\//, '');
  // The plain text, for mail apps that show no HTML.
  const text = live
    ? `${v.house}\n${head}\n\n${lead}\n\n${w.addr}${col} ${v.url}\n\n${w.tips.map(t => '- ' + t).join('\n')}\n\n--\n${fill(w.foot, v)}\n${w.stop}${col} ${unsub}\n`
    : `${v.house}\n${head}\n\n${lead}\n\n${fill(w.prog, v)}\n${[...left, w.publish].map((s, i) => (i ? '[ ] ' : '[>] ') + s).join('\n')}\n\n${btn}${col} ${link}\n\n--\n${fill(w.foot, v)}\n${w.stop}${col} ${unsub}\n`;
  const pct = Math.round(100 * doneN / total);
  const middle = live
    ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0"><tr><td style="background:${C.paper};border-radius:14px;padding:14px 16px">
<div style="font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${C.muted}">${escH(w.addr)}</div>
<a href="${escH(v.url)}" style="display:block;margin-top:4px;font-family:${SANS};font-size:17px;font-weight:600;line-height:24px;color:${C.ink};text-decoration:none;overflow-wrap:anywhere">${escH(shown.slice(0, shown.lastIndexOf('/') + 1)).replace(/\//g, '/<wbr>')}<span style="white-space:nowrap">${escH(shown.slice(shown.lastIndexOf('/') + 1))}</span></a></td></tr></table>
${button(link, btn)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:26px 0 0">${w.tips.map((t, i) => `<tr><td width="28" valign="top" style="padding:5px 0 10px">${shape(i)}</td><td valign="top" style="padding:0 0 10px;font-family:${SANS};font-size:16px;line-height:22px;color:${C.ink}">${escH(t)}</td></tr>`).join('')}</table>`
    : `<div style="margin:22px 0 8px;font-family:${SANS};font-size:14px;font-weight:600;color:${C.ink}">${escH(fill(w.prog, v))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="${pct}%" style="height:10px;background:${C.green};border-radius:999px 0 0 999px;font-size:0;line-height:0">&nbsp;</td><td style="height:10px;background:${C.line};border-radius:0 999px 999px 0;font-size:0;line-height:0">&nbsp;</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0">
${doneN ? row('done', fill(w.doneN, v)) : ''}${[...left, w.publish].map((s, i) => row(i ? 'todo' : 'next', s, i ? '' : w.next)).join('')}</table>
${button(link, btn)}
${left.length ? `<div style="margin:12px 0 0;font-family:${SANS};font-size:14px;line-height:20px;color:${C.muted};text-align:center">${escH(w.quick)}</div>` : ''}`;
  const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Gloock&family=Jost:wght@400;600;700&display=swap" rel="stylesheet"><title>${escH(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escH(lead)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 4px 14px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0 10px 0 0"><div style="width:20px;height:26px;border-radius:10px 10px 3px 3px;background:${C.ink}"></div></td><td valign="middle" style="font-family:${SANS};font-size:18px;font-weight:700;color:${C.ink}">${escH(brand)}</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:2px solid ${C.ink};border-radius:20px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${band(accentOf(g))}
<tr><td style="padding:22px 22px 26px">
<div style="font-family:${SANS};font-size:12.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.muted}">${escH(v.house)}</div>
<h1 style="margin:8px 0 0;font-family:${SERIF};font-weight:400;font-size:32px;line-height:36px;color:${C.ink}">${escH(head)}</h1>
<p style="margin:12px 0 0;font-family:${SANS};font-size:17px;line-height:25px;color:${C.ink}">${escH(lead)}</p>
${middle}
</td></tr></table></td></tr>
<tr><td style="padding:18px 8px 0;font-family:${SANS};font-size:13px;line-height:19px;color:${C.muted};text-align:center">${escH(fill(w.foot, v))}<br><a href="${escH(unsub)}" style="color:${C.muted};text-decoration:underline">${escH(w.stop)}</a></td></tr>
</table></td></tr></table></body></html>`;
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
  const brand = env.BRAND_NAME || 'Guest Guide Maker', domain = (env.MAIL_DOMAIN || '').trim();
  const from = env.NUDGE_FROM || (domain ? `${brand} <info@${domain}>` : `${brand} <onboarding@resend.dev>`);
  const replyTo = env.NUDGE_REPLY_TO || (domain ? `info@${domain}` : '');
  async function email(to, m, unsub) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.text, html: m.html, ...(replyTo ? { reply_to: replyTo } : {}), headers: { 'List-Unsubscribe': `<${unsub}>` } }) });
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
      const m = compose(type, g, { maker, brand, unsub: `${maker}/unsubscribe/?t=preview&lang=${lg}` });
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
  const guides = await get(`/rest/v1/guides?select=id,owner,slug,status,answers,theme,created_at,updated_at,finished_at&created_at=gte.${since}&status=in.(draft,published)`);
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
    const m = compose(type, guide, { maker, brand, unsub: `${maker}/unsubscribe/?t=${tok || 'TOKEN'}&lang=${lang(guide.answers || {})}` });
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
