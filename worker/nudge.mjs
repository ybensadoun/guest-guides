// Emails to hosts that move them from a saved guide to a guide their guests use (Yohann, 2 Dec 2026: "as soon as we grab
// someone's email, if they don't finish the guide, we push them to continue it"; BACKLOG item 3; the CRM plan of the same
// day, step 1: only the funnel, nothing about payment, which waits for the checkout conversation). Every hour on the
// server (timer guide-worker-nudge). The sequence, per house:
//   welcome  at once after the house is saved to an account ("Save my guide"): saved, one button back in; signed up on a
//            phone, it says to finish on a computer
//   r1       the next day or so, at least 3 hours after the host last worked on it: the steps left, the next one marked
//   r2       2 days after r1: about the very step they stopped at, why it matters to guests
//   r3       3.5 days after r2: a short plain note from the team, "anything in the way? reply", the last one (Yohann,
//            2 Dec 2026: no person's name anywhere, "who are these people?")
//   live     at once after the first publish: the link, a message to paste for guests (their language, and English),
//            the QR code to print, attached
//   share    5 days after live: did the guide reach your guests? where to put the link
// When (Yohann, 2 Dec 2026, "based on the user's time zone", then "suggest what you think is best"): welcome and live
// within the hour, between 8:00 and 21:00 the host's time; the others at the hour the host last worked on the guide,
// their time, kept between 8:00 and 21:00 (9:00 when unknown): the hour they showed they have time for it. The host's
// time zone is the browser's, kept with the house (answers._tz, onboarding-site/src/account.js), else the house's place,
// else Madrid. Rules: one email per account a day; no reminder while the host is at it (touched in the last 3 hours);
// none for a house made before NUDGE_SINCE (default 3 Dec 2026), the site's owners (table owners), an account that
// stopped them; reminders (r1, r2, r3, share) can be stopped alone, everything with "no emails at all" (email_prefs,
// worker/nudge.sql, the page onboarding-site/unsubscribe/). Each email sent is an event (kind nudge_email, data { type,
// lang, rid: Resend's id, left: steps left, test? }), so nothing goes twice. An email Resend reports bounced or marked
// as spam stops every email to that account (checked each run for the last 4 days).
// Measured without trackers (no open pixel): each button into the maker carries ?e=<type>, the maker keeps the click
// with the house (answers._mail); the outcome is the house published within 7 days. `--report` and the monthly report.
// Test mode until NUDGE_LIVE=1: every email goes to REPORT_EMAIL, its subject saying which host it was for.
//   node worker/nudge.mjs                     dry run: prints who would get what, sends nothing, writes nothing
//   node worker/nudge.mjs --send              sends and records (the timer)
//   node worker/nudge.mjs --preview [lang]    every email with a made-up house, to REPORT_EMAIL only (ca, es, fr, en)
//   node worker/nudge.mjs --report            the last 30 days: sent, clicked, published after
// Settings (the worker's env file): RESEND_API_KEY, REPORT_EMAIL, NUDGE_LIVE, BRAND_NAME (default Hello House Guide),
// MAIL_DOMAIN (the sender is then BRAND_NAME <info@MAIL_DOMAIN>, replies go there too; without it Resend's own sender,
// which only delivers to the Resend account's address), NUDGE_FROM and NUDGE_REPLY_TO (to override either), NUDGE_SINCE,
// MAKER_URL (default https://hellohouse.guide).
import { readFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { problem } from './alert.mjs';   // a failure of a real run (--send) is told to the owner (worker/alert.mjs, timer_failed)

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = resolve(HERE, '..');
const H1 = 3600e3, DAY = 24 * H1;
export const LANGS = ['en', 'ca', 'es', 'fr'];   // the maker's languages; a guide in another goes in English
export const REMINDERS = new Set(['r1', 'r2', 'r3', 'share']);   // what "no more reminders" stops
export const SINCE = Date.parse('2026-12-03T00:00:00Z');
const BUSY = 3 * H1;

// --- the host's time ---
const validTz = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return true; } catch { return false; } };
export function tzOf(a = {}) {
  if (typeof a._tz === 'string' && a._tz && validTz(a._tz)) return a._tz;
  const lat = +a.lat, lng = +a.lng;
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat > 27 && lat < 29.5 && lng > -18.5 && lng < -13) return 'Atlantic/Canary';
  return 'Europe/Madrid';   // Spain only for now (the maker's houses); a house elsewhere has its host's browser zone
}
export const localHour = (tz, now) => +new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(new Date(now));
// The hour the host works on the guide: the last time it was touched, their time, kept between 8:00 and 19:00 so that its
// two-hour window ends by 21:00; 9:00 when unknown.
export function activeHour(g) {
  const t = Date.parse(g.updated_at);
  if (!Number.isFinite(t)) return 9;
  return Math.min(19, Math.max(8, localHour(tzOf(g.answers || {}), t)));
}
export function inWindow(type, g, now) {
  const h = localHour(tzOf(g.answers || {}), now);
  if (type === 'welcome' || type === 'live') return h >= 8 && h < 21;
  const a = activeHour(g);
  return h >= a && h < a + 2;
}

// --- the steps ---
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
const publishedAt = g => Date.parse((g.answers || {})._sentAt || g.finished_at || g.updated_at);

// --- who gets what ---
// What one house is due now, or null. sent: Map type -> when it was sent (in this mode).
export function due(g, now, sent, since = SINCE) {
  const made = Date.parse(g.created_at), a = g.answers || {};
  if (!(made >= since)) return null;
  if (g.status === 'published') {
    if (!sent.has('live')) return now - publishedAt(g) < 3 * DAY && now - made < 30 * DAY ? 'live' : null;
    if (!sent.has('share')) { const t = now - sent.get('live'); return t >= 4.5 * DAY && t < 14 * DAY ? 'share' : null; }
    return null;
  }
  if (!unsent(g)) return null;
  if (!sent.has('welcome') && now - made < 2 * DAY) return 'welcome';
  if (now - Date.parse(g.updated_at) < BUSY) return null;   // the host is at it
  if (!sent.has('r1')) return now - made < 4 * DAY ? 'r1' : null;
  if (!sent.has('r2')) return now - sent.get('r1') >= 2 * DAY && now - made < 12 * DAY ? 'r2' : null;
  if (!sent.has('r3')) return now - sent.get('r2') >= 3.5 * DAY && now - made < 21 * DAY ? 'r3' : null;
  return null;
}

// Everyone's emails for this hour. users: [{ id, email }]; guides: rows; events: [{ guide_id, user_id, data, created_at }];
// stop: Set of user ids who get nothing; stopRem: Set of user ids who stopped reminders. One email per account a day:
// published houses first, then the one most recently touched.
export function plan({ users, guides, events, stop, stopRem = new Set(), now, test, since = SINCE }) {
  const sentFor = new Map(), today = new Set();
  for (const e of events) {
    const d = e.data || {};
    if (!!d.test !== !!test) continue;
    if (!sentFor.has(e.guide_id)) sentFor.set(e.guide_id, new Map());
    sentFor.get(e.guide_id).set(d.type, Date.parse(e.created_at));
    if (now - Date.parse(e.created_at) < 20 * H1) today.add(e.user_id);
  }
  const byId = new Map(users.map(u => [u.id, u])), out = [];
  const order = [...guides].sort((x, y) => (y.status === 'published') - (x.status === 'published') || Date.parse(y.updated_at) - Date.parse(x.updated_at));
  for (const g of order) {
    const u = byId.get(g.owner);
    if (!u || !u.email || stop.has(u.id) || today.has(u.id)) continue;
    const type = due(g, now, sentFor.get(g.id) || new Map(), since);
    if (!type || (REMINDERS.has(type) && stopRem.has(u.id)) || !inWindow(type, g, now)) continue;
    today.add(u.id);
    out.push({ type, user: u, guide: g });
  }
  return out;
}

// --- the words ---
// One table, four languages; French with its no-break spaces (U+202F before ? ! ;, U+00A0 before :). Spanish and Catalan
// say tú, French vous, as the maker does. {house} the guide's name, {n} steps left, {first} the next step, {brand}.
const NB = ' ', NN = ' ';
const W = {
  en: {
    welcomes: '{house}: your guide is saved', welcomeh: 'Your guide is saved',
    welcomel: 'Everything is kept in your account. Come back whenever you like: it opens where you left off.',
    welcomep: 'Finish it on your computer: the steps go quicker on a big screen. Open this email there and press the button.',
    wbtn: 'Continue my guide',
    r1s: '{house}: {n} steps to finish your guide', r1s0: '{house}: your guide is ready to publish', r1h: 'Your guide is almost ready',
    r1l: 'What is left are the answers only you know.',
    r2s: '{house}: next, {first}', r2h: 'One step at a time', r2l: 'Pick up where you left off. Next: {first}.',
    r3s: '{house}: can we help?',
    r3: 'Hi,\n\nYour guide for {house} is almost there: {state}.\n\nIs something in the way? Reply to this email and tell us. We read every answer, and it helps us make {brand} better.\n\nOr finish it now: {link}\n\nThe {brand} team',
    r3state: '{n} steps left, the next one is {first}', r3state0: 'it is all filled in, only publishing is left',
    zl: 'Everything is filled in. One step left: publish it, then share the link with your guests.',
    lives: 'Your guide for {house} is live', liveh: '{house} is live!', livel: 'Everything your guests need, in one link. Send it before they arrive.',
    shares: '{house}: did your guests get your guide?', shareh: 'Did your guests get your guide?',
    sharel: 'A guide helps when guests have it before they arrive. The easiest way: add the link to the message your listing sends before check-in.',
    how: ['Airbnb: in your messages, open the scheduled messages and add the link to the one sent before check-in.', 'Booking.com and other sites: add it to the automatic message sent before arrival.', 'In the house: print the QR code and leave it by the door.'],
    tips: ['Paste the message below into the message your listing sends before check-in.', 'Print the QR code attached to this email and leave it in the house.', 'Change anything in the maker, then publish again.'],
    msgl: 'A message for your guests', msgen: 'In English',
    msg: 'Hello! Here is our guide to the house and the area, with everything for your stay: {url} It opens on your phone. See you soon!',
    prog: '{d} of {t} steps done', doneN: '{d} steps done', next: 'Next', publish: 'Publish', quick: 'A minute or two a step. Everything else is filled in for you.',
    btn: 'Finish my guide', pbtn: 'Publish my guide', lbtn: 'Open my guide', addr: 'Your guide’s address', why: 'Why it matters',
    foot: 'You get this email because you made a guest guide with {brand}.', stopr: 'No more reminders', stopa: 'No emails at all', house: 'your house',
    step: {
      listing: 'With your listing link, most of the guide fills itself in: the rooms, the photos, the house rules.',
      guide: 'The name and the languages decide what your guests see first, and in which languages.',
      look: 'The colours and the cover are what make the guide feel like your house.',
      area: 'Tell us what your guests come for, and the places we suggest follow.',
      nearby: 'Keep the places you would send a friend to. Three are enough to start.',
      favourites: 'Your own bars and restaurants are the tips guests cannot find on Google. Three are enough.',
      rubbish: 'Which bin and which day: the question every host gets. Answer it once here.',
      transport: 'A taxi number and how to get around, ready before your guests need them.',
      onlyyou: 'Wi-Fi and how to get in: the first things guests ask. Add them once and they are in the guide.',
    },
  },
  es: {
    welcomes: '{house}: tu guía está guardada', welcomeh: 'Tu guía está guardada',
    welcomel: 'Todo se queda en tu cuenta. Vuelve cuando quieras: se abre donde lo dejaste.',
    welcomep: 'Termínala en tu ordenador: los pasos van más rápido en una pantalla grande. Abre este correo allí y pulsa el botón.',
    wbtn: 'Seguir con mi guía',
    r1s: '{house}: {n} pasos para terminar tu guía', r1s0: '{house}: tu guía está lista para publicar', r1h: 'Tu guía está casi lista',
    r1l: 'Solo faltan las respuestas que solo tú sabes.',
    r2s: '{house}: ahora, {first}', r2h: 'Paso a paso', r2l: 'Sigue donde lo dejaste. Siguiente: {first}.',
    r3s: '{house}: ¿te echamos una mano?',
    r3: 'Hola:\n\nTu guía de {house} está casi lista: {state}.\n\n¿Hay algo que te frena? Responde a este correo y cuéntanoslo. Leemos todas las respuestas y nos ayudan a mejorar {brand}.\n\nO termínala ahora: {link}\n\nEl equipo de {brand}',
    r3state: 'faltan {n} pasos, el siguiente es {first}', r3state0: 'está todo rellenado, solo falta publicarla',
    zl: 'Todo está rellenado. Solo falta publicarla y compartir el enlace con tus huéspedes.',
    lives: '¡Tu guía de {house} ya está publicada!', liveh: '¡{house} ya está en línea!', livel: 'Todo lo que tus huéspedes necesitan, en un enlace. Envíalo antes de que lleguen.',
    shares: '{house}: ¿les ha llegado la guía a tus huéspedes?', shareh: '¿Les ha llegado la guía a tus huéspedes?',
    sharel: 'Una guía ayuda cuando los huéspedes la tienen antes de llegar. Lo más fácil: añade el enlace al mensaje que tu anuncio envía antes de la llegada.',
    how: ['Airbnb: en tus mensajes, abre los mensajes programados y añade el enlace al que se envía antes de la llegada.', 'Booking.com y otras webs: añádelo al mensaje automático antes de la llegada.', 'En la casa: imprime el código QR y déjalo junto a la puerta.'],
    tips: ['Pega el mensaje de abajo en el mensaje que tu anuncio envía antes de la llegada.', 'Imprime el código QR adjunto y déjalo en la casa.', 'Cambia lo que quieras en el editor y vuelve a publicar.'],
    msgl: 'Un mensaje para tus huéspedes', msgen: 'En inglés',
    msg: '¡Hola! Aquí tienes nuestra guía de la casa y de la zona, con todo para tu estancia: {url} Se abre en el móvil. ¡Hasta pronto!',
    prog: '{d} de {t} pasos hechos', doneN: '{d} pasos hechos', next: 'Siguiente', publish: 'Publicar', quick: 'Un minuto o dos por paso. Todo lo demás ya está rellenado.',
    btn: 'Terminar mi guía', pbtn: 'Publicar mi guía', lbtn: 'Abrir mi guía', addr: 'La dirección de tu guía', why: 'Por qué importa',
    foot: 'Recibes este correo porque has creado una guía para huéspedes con {brand}.', stopr: 'No quiero más recordatorios', stopa: 'Ningún correo más', house: 'tu casa',
    step: {
      listing: 'Con el enlace de tu anuncio, la mayor parte de la guía se rellena sola: las habitaciones, las fotos, las normas.',
      guide: 'El nombre y los idiomas deciden lo primero que ven tus huéspedes, y en qué idiomas.',
      look: 'Los colores y la portada hacen que la guía se parezca a tu casa.',
      area: 'Dinos a qué vienen tus huéspedes y los sitios que te proponemos lo siguen.',
      nearby: 'Quédate con los sitios a los que mandarías a un amigo. Con tres basta para empezar.',
      favourites: 'Tus bares y restaurantes son los consejos que los huéspedes no encuentran en Google. Con tres basta.',
      rubbish: 'Qué contenedor y qué día: la pregunta que recibe todo anfitrión. Respóndela una vez aquí.',
      transport: 'Un número de taxi y cómo moverse, listos antes de que tus huéspedes los necesiten.',
      onlyyou: 'El wifi y cómo entrar: lo primero que preguntan los huéspedes. Añádelos una vez y estarán en la guía.',
    },
  },
  ca: {
    welcomes: '{house}: la guia està desada', welcomeh: 'La teva guia està desada',
    welcomel: 'Tot es queda al teu compte. Torna quan vulguis: s’obre on ho vas deixar.',
    welcomep: 'Acaba-la a l’ordinador: els passos van més ràpid en una pantalla gran. Obre aquest correu allà i prem el botó.',
    wbtn: 'Continuar la meva guia',
    r1s: '{house}: {n} passos per acabar la guia', r1s0: '{house}: la guia ja es pot publicar', r1h: 'La teva guia és gairebé a punt',
    r1l: 'Només falten les respostes que només saps tu.',
    r2s: '{house}: ara, {first}', r2h: 'Pas a pas', r2l: 'Continua on ho vas deixar. Següent: {first}.',
    r3s: '{house}: et donem un cop de mà?',
    r3: 'Hola,\n\nLa guia de {house} és gairebé a punt: {state}.\n\nHi ha alguna cosa que t’atura? Respon aquest correu i explica-ns-ho. Llegim totes les respostes i ens ajuden a millorar {brand}.\n\nO acaba-la ara: {link}\n\nL’equip de {brand}',
    r3state: 'falten {n} passos, el següent és {first}', r3state0: 'està tot emplenat, només falta publicar-la',
    zl: 'Tot està emplenat. Només falta publicar-la i compartir l’enllaç amb els teus hostes.',
    lives: 'La guia de {house} ja està publicada!', liveh: '{house} ja és en línia!', livel: 'Tot el que els teus hostes necessiten, en un enllaç. Envia’l abans que arribin.',
    shares: '{house}: els teus hostes han rebut la guia?', shareh: 'Els teus hostes han rebut la guia?',
    sharel: 'Una guia ajuda quan els hostes la tenen abans d’arribar. El més fàcil: afegeix l’enllaç al missatge que el teu anunci envia abans de l’arribada.',
    how: ['Airbnb: als teus missatges, obre els missatges programats i afegeix l’enllaç al que s’envia abans de l’arribada.', 'Booking.com i altres webs: afegeix-lo al missatge automàtic abans de l’arribada.', 'A la casa: imprimeix el codi QR i deixa’l al costat de la porta.'],
    tips: ['Enganxa el missatge de sota al missatge que el teu anunci envia abans de l’arribada.', 'Imprimeix el codi QR adjunt i deixa’l a la casa.', 'Canvia el que vulguis a l’editor i torna a publicar.'],
    msgl: 'Un missatge per als teus hostes', msgen: 'En anglès',
    msg: 'Hola! Aquí tens la nostra guia de la casa i de la zona, amb tot el que necessites per a l’estada: {url} S’obre al mòbil. Fins aviat!',
    prog: '{d} de {t} passos fets', doneN: '{d} passos fets', next: 'Següent', publish: 'Publicar', quick: 'Un minut o dos per pas. Tota la resta ja està emplenada.',
    btn: 'Acabar la meva guia', pbtn: 'Publicar la meva guia', lbtn: 'Obrir la meva guia', addr: 'L’adreça de la teva guia', why: 'Per què importa',
    foot: 'Reps aquest correu perquè has creat una guia per a hostes amb {brand}.', stopr: 'No vull més recordatoris', stopa: 'Cap correu més', house: 'casa teva',
    step: {
      listing: 'Amb l’enllaç del teu anunci, gairebé tota la guia s’emplena sola: les habitacions, les fotos, les normes.',
      guide: 'El nom i els idiomes decideixen el primer que veuen els teus hostes, i en quins idiomes.',
      look: 'Els colors i la portada fan que la guia s’assembli a casa teva.',
      area: 'Digues-nos a què vénen els teus hostes i els llocs que et proposem ho seguiran.',
      nearby: 'Queda’t amb els llocs on enviaries un amic. Amb tres n’hi ha prou per començar.',
      favourites: 'Els teus bars i restaurants són els consells que els hostes no troben a Google. Amb tres n’hi ha prou.',
      rubbish: 'Quin contenidor i quin dia: la pregunta que rep tot amfitrió. Respon-la un cop aquí.',
      transport: 'Un número de taxi i com moure’s, a punt abans que els hostes els necessitin.',
      onlyyou: 'El wifi i com entrar: el primer que pregunten els hostes. Afegeix-los un cop i seran a la guia.',
    },
  },
  fr: {
    welcomes: `{house}${NB}: votre guide est enregistré`, welcomeh: 'Votre guide est enregistré',
    welcomel: `Tout reste dans votre compte. Revenez quand vous voulez${NB}: il s’ouvre là où vous vous êtes arrêté.`,
    welcomep: `Finissez-le sur votre ordinateur${NB}: les étapes vont plus vite sur un grand écran. Ouvrez cet e-mail là-bas et appuyez sur le bouton.`,
    wbtn: 'Continuer mon guide',
    r1s: `{house}${NB}: {n} étapes pour finir votre guide`, r1s0: `{house}${NB}: votre guide est prêt à publier`, r1h: 'Votre guide est presque prêt',
    r1l: 'Il ne reste que les réponses que vous seul connaissez.',
    r2s: `{house}${NB}: maintenant, {first}`, r2h: 'Une étape à la fois', r2l: `Reprenez là où vous vous êtes arrêté. Ensuite${NB}: {first}.`,
    r3s: `{house}${NB}: pouvons-nous vous aider${NN}?`,
    r3: `Bonjour,\n\nVotre guide pour {house} est presque prêt${NB}: {state}.\n\nQuelque chose vous bloque${NN}? Répondez à cet e-mail pour nous le dire. Nous lisons toutes les réponses, et elles nous aident à améliorer {brand}.\n\nOu finissez-le maintenant${NB}: {link}\n\nL’équipe {brand}`,
    r3state: 'il reste {n} étapes, la prochaine est {first}', r3state0: 'tout est rempli, il ne reste qu’à le publier',
    zl: 'Tout est rempli. Il ne reste qu’à le publier, puis à partager le lien avec vos voyageurs.',
    lives: `Votre guide pour {house} est en ligne${NN}!`, liveh: `{house} est en ligne${NN}!`, livel: 'Tout ce dont vos voyageurs ont besoin, en un lien. Envoyez-le avant leur arrivée.',
    shares: `{house}${NB}: vos voyageurs ont-ils reçu votre guide${NN}?`, shareh: `Vos voyageurs ont-ils reçu votre guide${NN}?`,
    sharel: `Un guide aide quand les voyageurs l’ont avant d’arriver. Le plus simple${NB}: ajoutez le lien au message que votre annonce envoie avant l’arrivée.`,
    how: [`Airbnb${NB}: dans vos messages, ouvrez les messages programmés et ajoutez le lien à celui envoyé avant l’arrivée.`, `Booking.com et les autres sites${NB}: ajoutez-le au message automatique avant l’arrivée.`, `Dans le logement${NB}: imprimez le QR code et laissez-le près de la porte.`],
    tips: ['Collez le message ci-dessous dans le message que votre annonce envoie avant l’arrivée.', 'Imprimez le QR code joint à cet e-mail et laissez-le dans le logement.', 'Modifiez ce que vous voulez dans l’éditeur, puis publiez à nouveau.'],
    msgl: 'Un message pour vos voyageurs', msgen: 'En anglais',
    msg: `Bonjour${NN}! Voici notre guide du logement et des environs, avec tout pour votre séjour${NB}: {url} Il s’ouvre sur votre téléphone. À bientôt${NN}!`,
    prog: '{d} étapes sur {t} faites', doneN: '{d} étapes faites', next: 'Ensuite', publish: 'Publier', quick: 'Une minute ou deux par étape. Tout le reste est déjà rempli pour vous.',
    btn: 'Finir mon guide', pbtn: 'Publier mon guide', lbtn: 'Ouvrir mon guide', addr: 'L’adresse de votre guide', why: 'Pourquoi c’est utile',
    foot: 'Vous recevez cet e-mail parce que vous avez créé un guide pour vos voyageurs avec {brand}.', stopr: 'Plus de rappels', stopa: 'Plus aucun e-mail', house: 'votre logement',
    step: {
      listing: `Avec le lien de votre annonce, presque tout le guide se remplit seul${NB}: les chambres, les photos, le règlement.`,
      guide: 'Le nom et les langues décident de ce que vos voyageurs voient en premier, et dans quelles langues.',
      look: 'Les couleurs et la couverture font que le guide ressemble à votre logement.',
      area: 'Dites-nous pourquoi vos voyageurs viennent, et les lieux proposés suivent.',
      nearby: 'Gardez les lieux où vous enverriez un ami. Trois suffisent pour commencer.',
      favourites: 'Vos bars et restaurants sont les conseils que les voyageurs ne trouvent pas sur Google. Trois suffisent.',
      rubbish: `Quelle poubelle et quel jour${NB}: la question que reçoit chaque hôte. Répondez-y une fois ici.`,
      transport: 'Un numéro de taxi et comment se déplacer, prêts avant que vos voyageurs en aient besoin.',
      onlyyou: `Le wifi et comment entrer${NB}: les premières questions des voyageurs. Ajoutez-les une fois, ils seront dans le guide.`,
    },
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

// --- the look ---
// The guides' own (paper, ink, the four primaries, Gloock titles and Jost text where the mail app loads them, else Georgia
// and Helvetica), in tables so every mail app lays it out the same. The coloured band takes the guide's own deep colour
// when it has one. No pictures in the body: the covers are the listing site's, and a mail app may hide pictures. The last
// reminder is a plain note, on purpose: a person writing, not a campaign.
const C = { paper: '#F3EEE3', ink: '#121212', blue: '#1D4FA0', red: '#D52B1E', yellow: '#F5C400', green: '#0E7C46', line: '#E4DCCB', muted: '#5A5A5A' };
const SERIF = `'Gloock',Georgia,'Times New Roman',serif`, SANS = `'Jost',Helvetica,Arial,sans-serif`;
const accentOf = g => { const w = (g.theme || {}).world; return w && typeof w === 'object' && /^#[0-9a-f]{6}$/i.test(w.deep || '') ? w.deep : C.blue; };
const band = accent => `<tr><td style="background:${accent};height:84px;padding:0;font-size:0;line-height:0">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td valign="bottom" style="height:84px;padding:0"><div style="width:70px;height:70px;background:${C.red};border-radius:0 70px 0 0"></div></td>
<td valign="bottom" style="padding:0" width="60"><div style="width:0;height:0;border-left:26px solid transparent;border-right:26px solid transparent;border-bottom:44px solid ${C.ink}"></div></td>
<td valign="top" align="right" style="padding:16px 28px 0 0"><div style="width:48px;height:48px;background:${C.yellow};border-radius:50%"></div></td>
</tr></table></td></tr>`;
const button = (href, label) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 0"><tr>
<td align="center" bgcolor="${C.ink}" style="border-radius:999px;background:${C.ink}"><a href="${escH(href)}" style="display:block;padding:17px 24px;font-family:${SANS};font-size:18px;font-weight:600;line-height:22px;color:#ffffff;text-decoration:none;border-radius:999px">${escH(label)}&nbsp;&nbsp;&rarr;</a></td></tr></table>`;
const dot = kind => kind === 'done'
  ? `<div style="width:24px;height:24px;border-radius:50%;background:${C.green};color:#fff;font:700 14px/24px ${SANS};text-align:center">&#10003;</div>`
  : kind === 'next' ? `<div style="width:24px;height:24px;border-radius:50%;background:${C.yellow};color:${C.ink};font:700 14px/24px ${SANS};text-align:center">&rarr;</div>`
  : `<div style="width:20px;height:20px;border-radius:50%;border:2px solid ${C.ink}"></div>`;
const row = (kind, label, pill) => `<tr><td width="40" valign="middle" style="padding:11px 0;border-top:1.5px solid ${C.line}">${dot(kind)}</td>
<td valign="middle" style="padding:11px 0;border-top:1.5px solid ${C.line};font-family:${SANS};font-size:16px;line-height:22px;color:${kind === 'done' ? C.muted : C.ink};font-weight:${kind === 'next' ? 700 : 400}">${escH(label)}${pill ? `&nbsp;&nbsp;<span style="display:inline-block;background:${C.yellow};color:${C.ink};font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;padding:2px 8px;border-radius:999px;vertical-align:1px">${escH(pill)}</span>` : ''}</td></tr>`;
const shape = i => [`<div style="width:12px;height:12px;border-radius:50%;background:${C.blue}"></div>`, `<div style="width:12px;height:12px;background:${C.red}"></div>`, `<div style="width:12px;height:12px;border-radius:0 12px 0 0;background:${C.yellow}"></div>`][i % 3];
const bullets = xs => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0">${xs.map((t, i) => `<tr><td width="28" valign="top" style="padding:5px 0 10px">${shape(i)}</td><td valign="top" style="padding:0 0 10px;font-family:${SANS};font-size:16px;line-height:22px;color:${C.ink}">${escH(t)}</td></tr>`).join('')}</table>`;
const label = t => `<div style="font-family:${SANS};font-size:12px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:${C.muted}">${escH(t)}</div>`;
const softBox = inner => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 0"><tr><td style="background:${C.paper};border-radius:14px;padding:14px 16px">${inner}</td></tr></table>`;
const addrBox = (w, url) => {
  const shown = url.replace(/^https?:\/\//, ''), cut = shown.lastIndexOf('/') + 1;
  return softBox(`${label(w.addr)}<a href="${escH(url)}" style="display:block;margin-top:4px;font-family:${SANS};font-size:17px;font-weight:600;line-height:24px;color:${C.ink};text-decoration:none;overflow-wrap:anywhere">${escH(shown.slice(0, cut)).replace(/\//g, '/<wbr>')}<span style="white-space:nowrap">${escH(shown.slice(cut))}</span></a>`);
};
const msgBoxes = (msgs) => msgs.map(([t, m]) => softBox(`${label(t)}<div style="margin-top:6px;font-family:${SANS};font-size:16px;line-height:23px;color:${C.ink};overflow-wrap:anywhere">${escH(m)}</div>`)).join('');
// The logo beside the brand's name (8 Dec 2026): a picture served by the maker (onboarding-site/img/, 60 x 81 for sharp
// screens), shown at 20 x 27, about the old drawn door's 20 x 26; at the maker's own address, the one the links use.
const page = ({ l, subject, lead, brand, house, head, middle, g, foot, stops, maker }) => `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light">
<link href="https://fonts.googleapis.com/css2?family=Gloock&family=Jost:wght@400;600;700&display=swap" rel="stylesheet"><title>${escH(subject)}</title></head>
<body style="margin:0;padding:0;background:${C.paper}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${escH(lead)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${C.paper}" style="background:${C.paper}"><tr><td align="center" style="padding:24px 12px 32px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px">
<tr><td style="padding:0 4px 14px"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td valign="middle" style="padding:0 10px 0 0"><img src="${escH(maker)}/img/mark-email-60x81.png" width="20" height="27" alt="" style="display:block;border:0"></td><td valign="middle" style="font-family:${SANS};font-size:18px;font-weight:700;color:${C.ink}">${escH(brand)}</td></tr></table></td></tr>
<tr><td style="background:#ffffff;border:2px solid ${C.ink};border-radius:20px;overflow:hidden">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${band(accentOf(g))}
<tr><td style="padding:22px 22px 26px">
<div style="font-family:${SANS};font-size:12.5px;font-weight:700;letter-spacing:.12em;text-transform:uppercase;color:${C.muted}">${escH(house)}</div>
<h1 style="margin:8px 0 0;font-family:${SERIF};font-weight:400;font-size:32px;line-height:36px;color:${C.ink}">${escH(head)}</h1>
<p style="margin:12px 0 0;font-family:${SANS};font-size:17px;line-height:25px;color:${C.ink}">${escH(lead)}</p>
${middle}
</td></tr></table></td></tr>
<tr><td style="padding:18px 8px 0;font-family:${SANS};font-size:13px;line-height:19px;color:${C.muted};text-align:center">${escH(foot)}<br>${stops.map(([h, t]) => `<a href="${escH(h)}" style="color:${C.muted};text-decoration:underline">${escH(t)}</a>`).join('&nbsp;&nbsp;·&nbsp;&nbsp;')}</td></tr>
</table></td></tr></table></body></html>`;

// The guide's QR code, a GIF to print (qrcode-generator, one of the engine's packages, on the server).
async function qrGif(url) {
  const m = await import('qrcode-generator'), qr = (m.default || m)(0, 'M');
  qr.addData(url); qr.make();
  return qr.createDataURL(12, 4).replace(/^data:image\/gif;base64,/, '');
}

// One email: { subject, text, html, lang, attach?, fromName? }. maker: the maker's address; unsub(kind): this account's
// link to stop 'reminders' or 'all'; brand: the product's name.
export async function compose(type, g, { maker, unsub = k => `${maker}/unsubscribe/?k=${k}`, brand = 'Hello House Guide', qr = true }) {
  const a = g.answers || {}, l = lang(a), w = W[l];
  const leftSteps = stepsLeft(a), left = leftSteps.map(s => tr(s.title, l)), total = STEPS.length + 1, doneN = STEPS.length - left.length;
  const v = { house: String(a.guideName || '').trim() || w.house, n: left.length, first: left[0] || w.publish, url: `${maker}/${g.slug}`, d: doneN, t: total, brand };
  const col = l === 'fr' ? NB + ':' : ':';
  const link = `${maker}/?lang=${l}&e=${type}`;
  const stops = REMINDERS.has(type) ? [[unsub('reminders'), w.stopr], [unsub('all'), w.stopa]] : [[unsub('all'), w.stopa]];
  const footText = `--\n${fill(w.foot, v)}\n${stops.map(([h, t]) => `${t}${col} ${h}`).join('\n')}\n`;

  if (type === 'r3') {   // the plain note, from the team
    v.state = fill(left.length ? w.r3state : w.r3state0, v); v.link = link;
    const body = fill(w.r3, v), subject = fill(w.r3s, v);
    const html = `<!doctype html><html lang="${l}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:20px 16px;background:#ffffff">
<div style="max-width:560px;font-family:Helvetica,Arial,sans-serif;font-size:16px;line-height:24px;color:#1a1a1a">${body.split('\n\n').map(p => `<p style="margin:0 0 16px">${escH(p).replace(escH(link), `<a href="${escH(link)}" style="color:#1D4FA0">${escH(link.replace(/^https?:\/\//, '').replace(/\?.*$/, ''))}</a>`)}</p>`).join('')}
<p style="margin:28px 0 0;font-size:12px;line-height:18px;color:#777">${escH(fill(w.foot, v))}<br>${stops.map(([h, t]) => `<a href="${escH(h)}" style="color:#777">${escH(t)}</a>`).join(' · ')}</p></div></body></html>`;
    return { subject, text: `${body}\n\n${footText}`, html, lang: l };   // the sender stays the brand (Yohann, 2 Dec 2026: no person's name)
  }

  const steps = () => `<div style="margin:22px 0 8px;font-family:${SANS};font-size:14px;font-weight:600;color:${C.ink}">${escH(fill(w.prog, v))}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0"><tr>
<td width="${Math.round(100 * doneN / total)}%" style="height:10px;background:${C.green};border-radius:999px 0 0 999px;font-size:0;line-height:0">&nbsp;</td><td style="height:10px;background:${C.line};border-radius:0 999px 999px 0;font-size:0;line-height:0">&nbsp;</td></tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:16px 0 0">
${doneN ? row('done', fill(w.doneN, v)) : ''}${[...left, w.publish].map((s, i) => row(i ? 'todo' : 'next', s, i ? '' : w.next)).join('')}</table>`;
  const textSteps = () => `${fill(w.prog, v)}\n${[...left, w.publish].map((s, i) => (i ? '[ ] ' : '[>] ') + s).join('\n')}`;
  const guestMsgs = () => [[w.msgl, fill(w.msg, v)], ...(l === 'en' ? [] : [[`${w.msgl} (${w.msgen.toLowerCase()})`, fill(W.en.msg, v)]])];
  let subject, head, lead, middle, text, attach;
  if (type === 'welcome') {
    const phone = a._dev === 'phone' || a._dev === 'tablet';
    subject = fill(w.welcomes, v); head = w.welcomeh; lead = phone ? w.welcomep : w.welcomel;
    middle = steps() + button(link, w.wbtn);
    text = `${v.house}\n${head}\n\n${lead}\n\n${textSteps()}\n\n${w.wbtn}${col} ${link}\n\n${footText}`;
  } else if (type === 'r1' || type === 'r2') {
    subject = fill(left.length ? w[type + 's'] : w.r1s0, v); head = type === 'r1' ? w.r1h : w.r2h;
    lead = left.length ? fill(type === 'r1' ? w.r1l : w.r2l, v) : w.zl;
    const tip = type === 'r2' && leftSteps.length ? w.step[leftSteps[0].id] : '';
    const btn = left.length ? w.btn : w.pbtn;
    middle = (tip ? softBox(`${label(w.why)}<div style="margin-top:6px;font-family:${SANS};font-size:16px;line-height:23px;color:${C.ink}">${escH(tip)}</div>`) : '') + steps() + button(link, btn)
      + (left.length ? `<div style="margin:12px 0 0;font-family:${SANS};font-size:14px;line-height:20px;color:${C.muted};text-align:center">${escH(w.quick)}</div>` : '');
    text = `${v.house}\n${head}\n\n${lead}${tip ? `\n\n${w.why}${col} ${tip}` : ''}\n\n${textSteps()}\n\n${btn}${col} ${link}\n\n${footText}`;
  } else if (type === 'live') {
    subject = fill(w.lives, v); head = fill(w.liveh, v); lead = w.livel;
    middle = addrBox(w, v.url) + button(v.url, w.lbtn) + bullets(w.tips) + msgBoxes(guestMsgs());
    text = `${v.house}\n${head}\n\n${lead}\n\n${w.addr}${col} ${v.url}\n\n${w.tips.map(t => '- ' + t).join('\n')}\n\n${guestMsgs().map(([t, m]) => `${t}${col}\n${m}`).join('\n\n')}\n\n${footText}`;
    if (qr) attach = [{ filename: `${g.slug || 'guide'}-qr.gif`, content: await qrGif(v.url) }];
  } else if (type === 'share') {
    subject = fill(w.shares, v); head = w.shareh; lead = w.sharel;
    middle = bullets(w.how) + msgBoxes(guestMsgs()) + addrBox(w, v.url) + button(v.url, w.lbtn);
    text = `${v.house}\n${head}\n\n${lead}\n\n${w.how.map(t => '- ' + t).join('\n')}\n\n${guestMsgs().map(([t, m]) => `${t}${col}\n${m}`).join('\n\n')}\n\n${w.addr}${col} ${v.url}\n\n${footText}`;
  } else throw new Error('unknown email ' + type);
  const html = page({ l, subject, lead, brand, house: v.house, head, middle, g, foot: fill(w.foot, v), stops, maker });
  return { subject, text, html, lang: l, ...(attach ? { attach } : {}) };
}

// --- what the emails did (no trackers) ---
// For each real email of the last `days`: was its button pressed within 48 hours (answers._mail, kept by the maker), was
// the house published within 7 days after it.
export function results({ events, guides, now, days = 30 }) {
  const byId = new Map(guides.map(g => [g.id, g])), per = {};
  for (const e of events) {
    const d = e.data || {}, at = Date.parse(e.created_at);
    if (d.test || now - at > days * DAY) continue;
    const r = per[d.type] || (per[d.type] = { sent: 0, clicked: 0, published: 0 });
    r.sent++;
    const g = byId.get(e.guide_id), a = (g && g.answers) || {};
    if ((a._mail || []).some(c => c.e === d.type && c.t >= at && c.t - at < 2 * DAY)) r.clicked++;
    const p = g && g.status === 'published' ? publishedAt(g) : NaN;
    if (p >= at && p - at < 7 * DAY) r.published++;
  }
  return per;
}
export const resultLines = per => {
  const order = ['welcome', 'r1', 'r2', 'r3', 'live', 'share'], ks = Object.keys(per).sort((x, y) => order.indexOf(x) - order.indexOf(y));
  return ks.length ? ks.map(k => `${k}: ${per[k].sent} sent, ${per[k].clicked} button pressed within 48 h, ${per[k].published} published within 7 days`) : ['No email sent to hosts in this period.'];
};

// --- running it ---
function readEnv() {
  const env = { ...process.env };
  for (const f of [resolve(HERE, '.env.local'), resolve(ROOT, '.env')]) if (existsSync(f))
    for (const l of readFileSync(f, 'utf8').split('\n')) { const m = l.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && !(m[1] in env)) env[m[1]] = m[2].replace(/^['"]|['"]$/g, ''); }
  return env;
}
function db(env) {
  const URL_ = (env.SUPABASE_URL || 'https://dmoxszfwulolqkgxtxcp.supabase.co').replace(/\/$/, ''), KEY = env.SUPABASE_SERVICE_KEY;
  if (!KEY) throw new Error('Missing SUPABASE_SERVICE_KEY.');
  const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
  const get = async p => { const r = await fetch(URL_ + p, { headers: H }); if (!r.ok) throw new Error(`${p.split('?')[0]} ${r.status}`); return r.json(); };
  const send = (p, method, body, prefer = 'return=minimal') => fetch(URL_ + p, { method, headers: { ...H, Prefer: prefer }, body: JSON.stringify(body) });
  return { get, send };
}
// The monthly report's lines (worker/monthly.mjs): what the emails of the last 30 days did.
export async function monthlyLines(env = readEnv()) {
  const { get } = db(env), since = new Date(Date.now() - 40 * DAY).toISOString();
  const events = await get(`/rest/v1/events?select=guide_id,user_id,data,created_at&kind=eq.nudge_email&created_at=gte.${since}`);
  const ids = [...new Set(events.map(e => e.guide_id).filter(Boolean))];
  const guides = ids.length ? await get(`/rest/v1/guides?select=id,status,answers,finished_at,updated_at&id=in.(${ids.join(',')})`) : [];
  return resultLines(results({ events, guides, now: Date.now() }));
}

async function main() {
  const env = readEnv();
  const known = new Set(['--send', '--preview', '--report']), argv = process.argv.slice(2);
  const odd = argv.filter((x, i) => x.startsWith('-') ? !known.has(x) : argv[i - 1] !== '--preview');
  if (odd.length) { console.error(`Unknown option: ${odd.join(' ')}\nnode worker/nudge.mjs [--send] [--preview [lang]] [--report]`); process.exit(2); }
  const SEND = argv.includes('--send'), PREVIEW = argv.includes('--preview');
  const LIVE = env.NUDGE_LIVE === '1', maker = (env.MAKER_URL || 'https://hellohouse.guide').replace(/\/$/, '');
  const log = (...a) => console.log(new Date().toLocaleString('sv-SE'), ...a);
  const brand = env.BRAND_NAME || 'Hello House Guide', domain = (env.MAIL_DOMAIN || '').trim();
  const fromAddr = domain ? `info@${domain}` : 'onboarding@resend.dev';
  const replyTo = env.NUDGE_REPLY_TO || (domain ? `info@${domain}` : '');
  const since = env.NUDGE_SINCE ? Date.parse(env.NUDGE_SINCE) : SINCE;
  if (argv.includes('--report')) { console.log((await monthlyLines(env)).join('\n')); return; }
  async function email(to, m, unsubAll) {
    if (!env.RESEND_API_KEY) throw new Error('RESEND_API_KEY is not set');
    const from = env.NUDGE_FROM || `${m.fromName || brand} <${fromAddr}>`;
    const r = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [to], subject: m.subject, text: m.text, html: m.html, ...(replyTo ? { reply_to: replyTo } : {}),
        ...(m.attach ? { attachments: m.attach } : {}), headers: { 'List-Unsubscribe': `<${unsubAll}>` } }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(`Resend ${r.status} ${String(d.message || d.name || '').slice(0, 200)}`);
    return d.id || '';
  }

  if (PREVIEW) {
    const l = argv[argv.indexOf('--preview') + 1], lg = LANGS.includes(l) ? l : 'en';
    if (!env.REPORT_EMAIL) { console.error('REPORT_EMAIL is not set.'); process.exit(1); }
    // The guide buttons of live and share open a real published guide (PREVIEW_SLUG, its address; the code names none),
    // never a made-up address that lands on the viewer's "being prepared" page.
    const pslug = (env.PREVIEW_SLUG || '').trim();
    if (!pslug) { console.error('PREVIEW_SLUG is not set: the address of a published guide, for the buttons of the emails (PREVIEW_SLUG=<slug> node worker/nudge.mjs --preview <lang>).'); process.exit(1); }
    const base = { guideName: 'Casa Sol', sourceLang: lg, _draftAt: 1, slug: pslug, _seen: ['guide'], interests: ['x'], favEat: ['x'], _done: { look: true } };
    const cases = [['welcome', { _dev: 'desktop' }], ['welcome', { _dev: 'phone' }], ['r1', {}], ['r2', {}], ['r3', {}], ['live', {}], ['share', {}]];
    for (const [type, extra] of cases) {
      const g = { slug: pslug, status: 'draft', created_at: new Date().toISOString(), answers: { ...base, ...extra } };
      const m = await compose(type, g, { maker, brand, unsub: k => `${maker}/unsubscribe/?t=preview&k=${k}&lang=${lg}` });
      await email(env.REPORT_EMAIL, { ...m, subject: `[preview ${lg} ${type}${extra._dev ? ' ' + extra._dev : ''}] ${m.subject}` }, `${maker}/unsubscribe/?t=preview&k=all`);
      log('preview sent:', lg, type, m.subject);
      await new Promise(r => setTimeout(r, 600));   // Resend: 2 requests a second
    }
    return;
  }

  const { get, send } = db(env);
  // 1. Bounces and spam marks of the last 4 days, as Resend reports them: that account gets nothing more.
  const recent = await get(`/rest/v1/events?select=id,user_id,data,created_at&kind=eq.nudge_email&created_at=gte.${new Date(Date.now() - 4 * DAY).toISOString()}`);
  for (const e of recent.filter(e => (e.data || {}).rid && !(e.data || {}).final)) {
    if (!env.RESEND_API_KEY) break;
    const r = await fetch('https://api.resend.com/emails/' + e.data.rid, { headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY } });
    await new Promise(res => setTimeout(res, 600));
    if (!r.ok) continue;
    const last = (await r.json().catch(() => ({}))).last_event || '';
    const bad = last === 'bounced' || last === 'complained', done = bad || last === 'delivered' || Date.now() - Date.parse(e.created_at) > 3 * DAY;
    if (bad && SEND && !e.data.test) {
      const w = await send('/rest/v1/email_prefs?on_conflict=user_id', 'POST', { user_id: e.user_id, unsubscribed_at: new Date().toISOString(), reason: last }, 'resolution=merge-duplicates,return=minimal');
      log(`${last}: no more emails to that account${w.ok ? '' : ' (NOT saved: ' + w.status + ')'}`);
    } else if (bad) log(`${last} (${e.data.test ? 'a test email' : 'dry run'}): would stop every email to that account`);
    if (done && SEND) await send(`/rest/v1/events?id=eq.${e.id}`, 'PATCH', { data: { ...e.data, final: last || 'old' } });
  }
  // 2. This hour's emails.
  const users = [];
  for (let p = 1; ; p++) { const d = await get(`/auth/v1/admin/users?page=${p}&per_page=500`); users.push(...(d.users || []).map(u => ({ id: u.id, email: u.email }))); if ((d.users || []).length < 500) break; }
  const from40 = new Date(Date.now() - 40 * DAY).toISOString();
  const guides = await get(`/rest/v1/guides?select=id,owner,slug,status,answers,theme,created_at,updated_at,finished_at&created_at=gte.${from40}&status=in.(draft,published)`);
  const events = await get(`/rest/v1/events?select=guide_id,user_id,data,created_at&kind=eq.nudge_email&created_at=gte.${from40}`);
  const prefs = await get('/rest/v1/email_prefs?select=user_id,token,unsubscribed_at,off');
  const owners = await get('/rest/v1/owners?select=user_id');
  const stop = new Set([...prefs.filter(p => p.unsubscribed_at).map(p => p.user_id), ...owners.map(o => o.user_id)]);
  const stopRem = new Set(prefs.filter(p => (p.off || []).includes('reminders')).map(p => p.user_id));
  const todo = plan({ users, guides, events, stop, stopRem, now: Date.now(), test: !LIVE, since });
  log(`${todo.length} email(s) due${LIVE ? '' : ' (test mode: they go to REPORT_EMAIL)'}${SEND ? '' : ' (dry run: nothing sent)'}`);
  let sent = 0, failed = 0;
  for (const { type, user, guide } of todo) {
    let tok = (prefs.find(p => p.user_id === user.id) || {}).token;
    if (!tok && SEND) {
      const r = await send('/rest/v1/email_prefs?on_conflict=user_id', 'POST', { user_id: user.id }, 'resolution=merge-duplicates,return=representation');
      tok = r.ok ? ((await r.json())[0] || {}).token : null;
      if (!tok) { log('no unsubscribe token, skipped:', guide.slug || guide.id); failed++; continue; }
    }
    const l = lang(guide.answers || {}), unsub = k => `${maker}/unsubscribe/?t=${tok || 'TOKEN'}&k=${k}&lang=${l}`;
    const m = await compose(type, guide, { maker, brand, unsub });
    const to = LIVE ? user.email : env.REPORT_EMAIL;
    log(`${type} ${m.lang} ${guide.slug || guide.id}: "${m.subject}"`);
    if (!SEND) continue;
    if (!to) { log('REPORT_EMAIL is not set: nothing sent'); break; }
    try {
      const rid = await email(to, LIVE ? m : { ...m, subject: `[test, for ${user.email}] ${m.subject}` }, unsub('all'));
      const r = await send('/rest/v1/events', 'POST', { kind: 'nudge_email', user_id: user.id, guide_id: guide.id, data: { type, lang: m.lang, rid, left: stepsLeft(guide.answers || {}).length, ...(LIVE ? {} : { test: true }) } });
      if (!r.ok) log('sent but NOT recorded:', r.status);
      sent++;
    } catch (e) { log('NOT sent:', e.message); failed++; }
    await new Promise(r => setTimeout(r, 600));
  }
  log(`done: ${sent} sent, ${failed} failed`);
  if (failed) process.exitCode = 1;
}
// Run by its timer with --send: a run that stops, or emails not sent, are told (a dry run or a preview never)
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const SENDING = process.argv.includes('--send') && !process.argv.includes('--preview') && !process.argv.includes('--report');
  try { await main(); }
  catch (e) { if (SENDING) await problem('timer_failed', `nudge.mjs: ${e.message}`); throw e; }
  if (SENDING && process.exitCode === 1) await problem('timer_failed', 'nudge.mjs: some emails to hosts were not sent (journalctl -u guide-worker-nudge)');
}
