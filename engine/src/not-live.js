// The page of an address with no guide to show: a guide not published yet, one its host took offline, or a mistyped
// address (the viewer cannot tell them apart: the database only says whether a published guide is there).
// Yohann, 2 Dec 2026 (F8), on the plain "This guide is being prepared" of before: "For someone who hasn't finished, this
// is really not appealing... we cannot redirect to this empty website... at this point, we should be able to showcase
// what we can do". Built 6 Dec 2026. What other products do, read the same day: a designed page stands in for a site
// that is not open (Shopify shows its own landing page while a shop is private), with a way in for its owner.
// So, never a dead end:
//   1. the product's own look (the maker's: paper, the night card, Gloock and Onest), not a guide's, since there is none;
//   2. one honest sentence for a guest (never "contact your host": ../../CLAUDE.md of the notes);
//   3. a way in for the owner: Log in opens the maker (/?login), where the guide is finished and published;
//   4. what a finished guide looks like: the sample guide of the maker's first page (/sample?embed), in a phone, to tap
//      (drawn at a phone's width and scaled to the frame, as on that page; if it does not come within 8 s the phone goes
//      and the page stays whole), and one button to make a guide. On a phone: the words, the owner's way in, the sample,
//      then the button; on a wide screen the button sits under the owner's way in, beside the phone.
// In the guides' six languages, picked like a guide's (?lang, then lang-pick.js). Loaded only when needed (viewer.js).
import { pickLang } from './lang-pick.js';

const T = {
  en: { tag: 'Not live yet', title: 'This guide is not live yet', text: 'Its host is still getting it ready. Come back a little later.',
    mineQ: 'Is this your guide?', mineT: 'Log in to see it and finish it.', mineB: 'Log in',
    showH: 'What a finished guide looks like', showT: 'Hello House Guide writes the guest guide of a holiday home from its listing link.', showB: 'Make my guide', note: 'A sample guide. Tap around.' },
  es: { tag: 'Aún no publicada', title: 'Esta guía aún no está publicada', text: 'Su anfitrión la está terminando. Vuelve un poco más tarde.',
    mineQ: '¿Es tu guía?', mineT: 'Entra para verla y terminarla.', mineB: 'Entrar',
    showH: 'Así es una guía terminada', showT: 'Hello House Guide escribe la guía para huéspedes de una casa vacacional a partir del enlace de su anuncio.', showB: 'Crear mi guía', note: 'Una guía de ejemplo. Tócala.' },
  fr: { tag: 'Pas encore en ligne', title: 'Ce guide n’est pas encore en ligne', text: 'Son hôte le prépare encore. Revenez un peu plus tard.',
    mineQ: 'C’est votre guide ?', mineT: 'Connectez-vous pour le voir et le terminer.', mineB: 'Connexion',
    showH: 'Voici un guide terminé', showT: 'Hello House Guide rédige le guide des voyageurs d’une location de vacances à partir du lien de son annonce.', showB: 'Créer mon guide', note: 'Un exemple de guide. Touchez pour explorer.' },
  ca: { tag: 'Encara no publicada', title: 'Aquesta guia encara no està publicada', text: 'L’amfitrió encara l’està acabant. Torna una mica més tard.',
    mineQ: 'És la teva guia?', mineT: 'Entra per veure-la i acabar-la.', mineB: 'Entra',
    showH: 'Així és una guia acabada', showT: 'Hello House Guide escriu la guia per als hostes d’una casa de vacances a partir de l’enllaç del seu anunci.', showB: 'Crea la meva guia', note: 'Una guia d’exemple. Toca-la.' },
  de: { tag: 'Noch nicht online', title: 'Dieser Guide ist noch nicht online', text: 'Der Gastgeber richtet ihn noch ein. Schau etwas später wieder vorbei.',
    mineQ: 'Ist das dein Guide?', mineT: 'Melde dich an, um ihn anzusehen und fertigzustellen.', mineB: 'Anmelden',
    showH: 'So sieht ein fertiger Guide aus', showT: 'Hello House Guide schreibt den Gästeguide einer Ferienunterkunft aus dem Link ihres Inserats.', showB: 'Meinen Guide erstellen', note: 'Ein Beispielguide. Tipp dich durch.' },
  nl: { tag: 'Nog niet online', title: 'Deze gids staat nog niet online', text: 'De host maakt hem nog af. Kom wat later terug.',
    mineQ: 'Is dit jouw gids?', mineT: 'Log in om hem te bekijken en af te maken.', mineB: 'Inloggen',
    showH: 'Zo ziet een afgewerkte gids eruit', showT: 'Hello House Guide schrijft de gastengids van een vakantiehuis op basis van de link van de advertentie.', showB: 'Mijn gids maken', note: 'Een voorbeeldgids. Tik maar rond.' },
};
export const NOT_LIVE_LANGS = Object.keys(T);
export const notLiveText = l => T[l] || T.en;

const CSS = `
#notLive{position:fixed;inset:0;z-index:300;overflow:auto;overscroll-behavior:contain;background:#EFEDE8;color:#16202E;
  font:400 17px/1.5 "Onest",ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-text-size-adjust:100%}
#notLive *{box-sizing:border-box;hyphens:manual;-webkit-hyphens:manual}
#notLive a{color:inherit}
#notLive :focus-visible{outline:3px solid #16202E;outline-offset:2px}
#notLive .nl-in{max-width:952px;margin:0 auto;padding:14px 16px 40px;display:flex;flex-direction:column;gap:18px}
#notLive .nl-brand{display:inline-flex;align-items:center;gap:10px;text-decoration:none;min-height:48px;align-self:flex-start}
#notLive .nl-door{width:30px;height:38px;border-radius:15px 15px 3px 3px;background:#14233A;position:relative;flex:none}
#notLive .nl-door::after{content:"";position:absolute;right:7px;top:19px;width:6px;height:6px;border-radius:50%;background:#F3B55B}
#notLive .nl-brand b{font:400 26px/1 "Gloock",Georgia,"Times New Roman",serif}
#notLive .nl-card{border-radius:28px;background:linear-gradient(180deg,#14233A 0%,#1E3352 100%);color:#F4F1EA;padding:28px 18px;display:grid;gap:28px}
#notLive .nl-tx{display:grid;gap:14px;justify-items:start;min-width:0}
#notLive .nl-tag{display:inline-block;font:600 12.5px/1 "Onest",system-ui,sans-serif;letter-spacing:.12em;text-transform:uppercase;color:#14233A;background:#F3B55B;border-radius:999px;padding:8px 12px}
#notLive h1{margin:0;font:400 clamp(34px,8.5vw,54px)/1.04 "Gloock",Georgia,"Times New Roman",serif;letter-spacing:-.01em;text-wrap:balance}
#notLive .nl-lead{margin:0;font-size:18px;color:#D9DEE6;max-width:34ch}
#notLive .nl-mine{width:100%;max-width:440px;background:#F6F4F0;color:#16202E;border-radius:20px;padding:18px;display:grid;gap:6px;margin-top:6px}
#notLive .nl-mine b{font-weight:700;font-size:17px}
#notLive .nl-mine p{margin:0;color:#59606B;font-size:16px}
#notLive .nl-btn{display:flex;align-items:center;justify-content:center;gap:8px;min-height:52px;padding:12px 20px;border-radius:999px;font:700 17px/1.2 "Onest",system-ui,sans-serif;text-decoration:none;text-align:center}
#notLive .nl-btn.lamp{background:#F3B55B;color:#2A1A04;margin-top:10px}
#notLive .nl-btn.line{background:#F6F4F0;color:#16202E}
#notLive .nl-show{display:grid;gap:14px;justify-items:center;text-align:center;min-width:0}
#notLive .nl-show h2{margin:0;font:400 24px/1.15 "Gloock",Georgia,serif;color:#F4F1EA;text-wrap:balance}
#notLive .nl-phone{width:min(100%,292px);aspect-ratio:292/600;border-radius:44px;background:#0B0F16;padding:10px;box-shadow:0 18px 40px rgba(0,0,0,.35);position:relative}
#notLive .nl-phone::before{content:"";position:absolute;left:50%;top:18px;width:72px;height:20px;margin-left:-36px;border-radius:12px;background:#0B0F16;z-index:1}
#notLive .nl-scr{width:100%;height:100%;border-radius:34px;overflow:hidden;background:#F3EEE3;position:relative}
#notLive .nl-scr iframe{display:block;position:absolute;left:0;top:0;width:390px;height:100%;border:0;transform-origin:0 0}
#notLive .nl-note{margin:0;font-size:14.5px;color:#AEB7C4}
#notLive .nl-make{display:grid;gap:12px;justify-items:center;text-align:center;min-width:0}
#notLive .nl-make p{margin:0;max-width:40ch;color:#D9DEE6}
#notLive .nl-make .nl-btn{width:100%;max-width:440px}
#notLive .nl-card.plain .nl-show{display:none}
@media (min-width:860px){
  #notLive .nl-card{grid-template-columns:minmax(0,1fr) 320px;grid-template-areas:"tx show" "make show";grid-template-rows:auto auto;align-content:center;padding:40px;column-gap:40px;row-gap:26px}
  #notLive .nl-tx{grid-area:tx;align-self:end}
  #notLive .nl-show{grid-area:show;align-self:center}
  #notLive .nl-make{grid-area:make;align-self:start;justify-items:start;text-align:left;max-width:440px;border-top:1px solid rgba(244,241,234,.18);padding-top:22px}
  #notLive .nl-lead{font-size:19px}
  #notLive .nl-card.plain{grid-template-columns:minmax(0,1fr);grid-template-areas:"tx" "make";padding:56px 40px}
}`;

const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Draws the page over the viewer's empty shell. home: the maker's address ('/' on hellohouse.guide).
export function notLive({ home = '/', sample = '/sample' } = {}) {
  const q = new URLSearchParams(location.search).get('lang');
  const lang = NOT_LIVE_LANGS.includes(q) ? q : pickLang(navigator.languages || [navigator.language || 'en'], NOT_LIVE_LANGS);
  const t = notLiveText(lang);
  document.documentElement.lang = lang; document.title = t.title + ' · Hello House Guide';
  for (const f of ['gloock@5/400.css', 'onest@5/400.css', 'onest@5/600.css', 'onest@5/700.css']) {
    const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = 'https://cdn.jsdelivr.net/npm/@fontsource/' + f; document.head.appendChild(l);
  }
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const meta = document.querySelector('meta[name="theme-color"]'); if (meta) meta.setAttribute('content', '#EFEDE8');
  const el = document.createElement('div'); el.id = 'notLive';
  el.innerHTML = `<div class="nl-in">
    <a class="nl-brand" href="${esc(home)}"><span class="nl-door" aria-hidden="true"></span><b translate="no">Hello House Guide</b></a>
    <main class="nl-card">
      <div class="nl-tx">
        <span class="nl-tag">${esc(t.tag)}</span>
        <h1>${esc(t.title)}</h1>
        <p class="nl-lead">${esc(t.text)}</p>
        <div class="nl-mine"><b>${esc(t.mineQ)}</b><p>${esc(t.mineT)}</p><a class="nl-btn lamp" href="${esc(home)}?login">${esc(t.mineB)}</a></div>
      </div>
      <div class="nl-show">
        <h2>${esc(t.showH)}</h2>
        <div class="nl-phone"><div class="nl-scr"><iframe src="${esc(sample)}?embed&amp;lang=${lang}" title="${esc(t.note)}"></iframe></div></div>
        <p class="nl-note">${esc(t.note)}</p>
      </div>
      <div class="nl-make"><p>${esc(t.showT)}</p><a class="nl-btn line" href="${esc(home)}">${esc(t.showB)}</a></div>
    </main>
  </div>`;
  document.body.appendChild(el);
  document.body.style.overflow = 'hidden';
  // The sample is drawn at a phone's width (390 px) and scaled to the frame; if the viewer inside says there is no guide,
  // or says nothing within 8 s (offline), the phone goes and the page stays whole.
  const card = el.querySelector('.nl-card'), scr = el.querySelector('.nl-scr'), fr = scr.querySelector('iframe');
  const fit = () => { const k = scr.clientWidth / 390; if (k > 0) { fr.style.transform = `scale(${k})`; fr.style.height = scr.clientHeight / k + 'px'; } };
  if (typeof ResizeObserver === 'function') new ResizeObserver(fit).observe(scr);
  fit();
  const off = () => { card.classList.add('plain'); fr.remove(); removeEventListener('message', heard); };
  const timer = setTimeout(off, 8000);
  function heard(e) {
    if (e.source !== fr.contentWindow || !e.data || !e.data.guideEmbed) return;
    clearTimeout(timer); if (e.data.guideEmbed !== 'shown') off(); else removeEventListener('message', heard);
  }
  addEventListener('message', heard);
  fr.addEventListener('error', () => { clearTimeout(timer); off(); });
  return el;
}
