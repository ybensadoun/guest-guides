/* ---------- The house guide's rooms, as the build files them (Yohann, 8 Dec 2026: "I would have expected you to interpret
   it"; engine/src/modules/info/README.md, rule 25) ----------
   The builder's phone (preview.js houseParts) and the room cards' "Your guide already says" (start.js roomSays) follow the
   generator (engine/scripts/generate-site.py, the house guide's part) line for line: its tables and words come pasted by
   build.py as HG_RULE, never retyped, and a thing is matched with the builder's own rule (amen.js amenMatch, the
   generator's am_match). For a tip "Thing: words": words that are only rooms of the house make the thing one of each
   room's things, no line; words that mean the whole house give one line "Heating in every room" in Good to know; anything
   else is a tip in the room its words name, else in the thing's room. The listing's things go into their rooms, three in
   the line under the title and the rest in "Also in ...", never one the host wrote about. The two must stay in step: the
   check group `house-tips` (onboarding-site/test/check.mjs) feeds the phone the four lines of the generator's test
   (worker/test/generate-house-tips.test.mjs) and compares room by room. */
const HGR = (() => {
  const R = HG_RULE, rx = s => new RegExp(s, 'i');
  const KW = Object.fromEntries(Object.entries(R.KW).map(([k, s]) => [k, rx(s)])), AMKW = Object.fromEntries(Object.entries(R.AM_KW).map(([k, s]) => [k, rx(s)]));
  const SAFE = rx(R.SAFE), JUST = new RegExp('^(?:' + R.JUST_ROOM + ')$', 'i'), ART = new Set(R.ART), AND = new Set(R.AND);
  const fold = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim();
  const flat = s => fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const bare = s => { const ws = flat(s).split(' ').filter(Boolean); while (ws.length && ART.has(ws[0])) ws.shift(); return ws.join(' '); };
  const EVERY = new Set(R.everywhere.map(bare).filter(Boolean));
  const WORDS = new Map(); for (const [k, ws] of Object.entries(R.roomWords)) for (const w of ws) { const b = bare(w); if (b) WORDS.set(b, k); }   // the last word wins, as in the generator's table
  const qs = R.roomQualifiers.map(flat).filter(Boolean).sort((a, b) => b.length - a.length).map(q => q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const QUAL = qs ? new RegExp(`^(${qs}) | (${qs})$`, 'g') : null;
  const kindOf = r => R.ROOM_KEY[(r && r.c) || ''] || 'other';
  const thingRoom = w => /outdoor|outside/i.test(w) && !AMKW.pool.test(w) ? 'outside' : Object.keys(AMKW).find(k => AMKW[k].test(w)) || (SAFE.test(w) ? 'other' : null);
  const baseOf = it => it.of || it.id;
  function partsOf(t) {   // "Main bedroom, Living room and attic": ["main bedroom", "living room", "attic"]
    const out = [];
    for (const chunk of String(t).split(/[,;/&+]/)) { let cur = []; for (const w of flat(chunk).split(' ').filter(Boolean)) { if (AND.has(w)) { if (cur.length) out.push(cur.join(' ')); cur = []; } else cur.push(w); } if (cur.length) out.push(cur.join(' ')); }
    return out;
  }
  const textLines = t => String(t || '').split('\n').map(x => x.replace(/^\s*[-*•]\s*/, '').trim()).filter(Boolean);
  // rooms: the host's rooms [{ n, c, t }]; howTos: the tips, one a line; listing: the listing's own things (answers.listingAmenities);
  // lang: the guide's language. Out: { order, items, things, sub, body } by part id (living, kitchen, ... other), items as
  // text in that language, things as amenity items.
  function file({ rooms = [], howTos = '', listing = [], tips = [], lang = 'en' }) {
    const ROOMS = R.ROOMS, items = Object.fromEntries(ROOMS.map(k => [k, []])), hostThings = Object.fromEntries(ROOMS.map(k => [k, []])), hostSaid = Object.fromEntries(ROOMS.map(k => [k, new Set()])), saidAll = new Set();
    const HOUSE = new Map(); for (const r of rooms) { const b = bare(r.n); if (!HOUSE.has(b)) HOUSE.set(b, kindOf(r)); }
    const roomOf = part => { let s = bare(part).replace(/ \d+$/, ''); if (!s) return null; if (HOUSE.has(s)) return HOUSE.get(s); if (QUAL) s = s.replace(QUAL, ''); return WORDS.get(s) || null; };
    const name = it => (it.t[lang] || it.t.en);
    for (const ln of textLines(howTos)) {
      if (/:\s*$/.test(ln)) continue;
      const has = ln.includes(':'), i = ln.indexOf(':'), head = has ? ln.slice(0, i) : ln, tail = has ? ln.slice(i + 1) : '';
      const id = has ? amenMatch(head) : '', it = id ? AM_BY[id] : null;
      const named = has ? partsOf(tail).map(roomOf) : [];
      if (it) {
        if (EVERY.has(bare(tail))) { items.other.push(R.everyRoom[lang] ? R.everyRoom[lang].replace('{thing}', name(it)) : R.everyRoom.en.replace('{thing}', it.t.en)); saidAll.add(baseOf(it)); continue; }
        if (named.length && named.every(Boolean)) { for (const k of [...new Set(named)]) if (hostThings[k].every(x => baseOf(x) !== baseOf(it))) hostThings[k].push(it); saidAll.add(baseOf(it)); continue; }
      }
      const k = named.find(Boolean) || (it && thingRoom(it.t.en)) || Object.keys(KW).find(r => KW[r].test(ln)) || 'other';
      items[k].push(ln);
      if (it) hostSaid[k].add(baseOf(it));
    }
    // A room's own words: in its card; several rooms of a kind, the room's name in front (never the card's own title).
    const isTitle = r => { const k = kindOf(r), t = (HG_PARTS.parts.find(p => p.id === k) || {}).title || {}; return Object.values(t).some(x => flat(x) === flat(r.n)); };
    for (const r of rooms) { const shared = rooms.filter(x => kindOf(x) === kindOf(r)).length > 1; for (const ln of textLines(r.t)) items[kindOf(r)].push(shared && !isTitle(r) ? `${String(r.n).trim()}: ${ln}` : ln); }
    for (const t of tips) if (items[t.room]) items[t.room].push(t.t[lang] || t.t.en);   // the ready-made tips the host ticked, after the host's own lines
    // The listing's things in their rooms, then what the host said wins: a thing placed is not listed again, the host's first.
    const am = Object.fromEntries(ROOMS.map(k => [k, []]));
    for (const x of (listing || []).map(v => String(v || '').trim()).filter(Boolean)) {
      const it = AM_BY[x] || AM_BY[amenMatch(x)]; if (!it) continue;
      const ours = it.t.en;
      if (it.g === 'views') continue;
      if ((/^(wifi|wi-fi|essentials|tv)$/i.test(x) || /parking|wifi/i.test(x + ' | ' + ours)) && !/smart tv/i.test(x)) continue;
      if (JUST.test(x) || JUST.test(ours)) continue;
      const k = thingRoom(x + ' | ' + ours); if (k && !am[k].includes(it)) am[k].push(it);
    }
    for (const k of ROOMS) am[k] = [...hostThings[k], ...am[k].filter(x => !saidAll.has(baseOf(x)) && !hostSaid[k].has(baseOf(x)) && hostThings[k].every(y => baseOf(y) !== baseOf(x)))];
    const low = x => x.slice(1, 2) && x.slice(1, 2) === x.slice(1, 2).toLowerCase() && x.slice(1, 2) !== x.slice(1, 2).toUpperCase() ? x.charAt(0).toLowerCase() + x.slice(1) : x;
    const say = its => its.map((x, i) => i === 0 || lang === 'de' ? name(x) : low(name(x))).join(', ');
    const sub = {}, body = {};
    for (const k of ROOMS) if (am[k].length) { sub[k] = say(am[k].slice(0, 3)); if (am[k].length > 3) { const s = say(am[k].slice(3)); body[k] = `${(R.ALSO[k] || {})[lang] || R.ALSO[k].en}${lang === 'fr' ? ' ' : ''}: ${lang === 'de' ? s : low(s)}.`; } }
    const first = [...new Set(rooms.map(kindOf))].filter(k => k !== 'other');
    return { order: [...first, ...ROOMS.filter(k => !first.includes(k))], items, things: am, sub, body };
  }
  return { file, kindOf, flat, bare };
})();
