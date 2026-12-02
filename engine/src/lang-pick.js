// The language a guide (and the maker's own pages) opens in when the address names none and no choice is remembered
// (Yohann, 2 Dec 2026: "these should be rules that already exist", "the larger most used language always wins",
// "English always being the last one"). The rule is Unicode CLDR's data, made into lang-table.js by
// engine/scripts/lang-table.mjs; nothing is asked of anyone when a guest opens a guide. In order:
//   1. the phone's languages, in the phone's order, when the guide has one (the country is ignored: es-MX reads es);
//   2. else, for each of the phone's languages in order: the main languages of that phone's country, the most used first
//      (Basque on a French phone reads French, Arabic on a Moroccan phone French, Urdu on an Indian phone English);
//      then a language its readers understand (Catalan, Galician and Basque read Spanish, Breton French, Frisian Dutch);
//      then the country's other languages, the most used first;
//   3. English; 4. the guide's first language.
// No imports but the table: onboarding-site/src/build.py pastes both files into the maker's page.
import { LANG_TABLE } from './lang-table.js';

// "ca-ES", "zh-Hant-TW", "es_MX", "es-419" -> { l: 'ca', r: 'ES' }: the language, and the country when the tag has one.
const parse = tag => {
  const [l, ...rest] = String(tag || '').split(/[-_]/);
  return { l: l.toLowerCase(), r: (rest.find(x => /^[A-Za-z]{2}$/.test(x)) || '').toUpperCase() };
};
const list = s => (s ? s.split(',') : []);

export function pickLang(phone, offered, table = LANG_TABLE) {
  const tags = (phone || []).map(parse).filter(t => t.l);
  for (const { l } of tags) if (offered.includes(l)) return l;
  for (const { l, r } of tags) {
    const [main, other] = (table.regions[r] || '|').split('|');
    for (const tier of [list(main), list(table.close[l]), list(other)]) {
      const c = tier.find(x => offered.includes(x));
      if (c) return c;
    }
  }
  return offered.includes('en') ? 'en' : offered[0];
}
