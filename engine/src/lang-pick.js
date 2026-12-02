// Which language a guide opens in, from the phone's own languages (its settings, never where the phone is), when the
// address names none and no choice is remembered (Yohann, 2 Dec 2026): the first of the phone's languages the guide
// offers; else a close one, so a phone in Catalan, Galician or Basque reads Spanish before English when the guide has no
// Catalan ("if I'm in Catalonia, but that website is not available in Catalan, then it defaults to Spanish. And if ...
// Spanish is not available, then it defaults to English. So English is always the last default"); else English; else the
// guide's first language. No guide in it: tested in engine/scripts/lang-pick.test.mjs.
export const CLOSE = { ca: 'es', gl: 'es', eu: 'es' };
export function pickLang(phone, offered) {
  const codes = (phone || []).map(l => String(l).slice(0, 2).toLowerCase());
  for (const c of codes) if (offered.includes(c)) return c;
  for (const c of codes) if (CLOSE[c] && offered.includes(CLOSE[c])) return CLOSE[c];
  return offered.includes('en') ? 'en' : offered[0];
}
