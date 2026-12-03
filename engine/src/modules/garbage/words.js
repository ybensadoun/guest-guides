// A bin as a host says it, with its article ("the small brown bin"), read into the three ways the guide says a bin (README.md,
// rule 20): its name alone ("small brown bin"), with its article ("the small brown bin") and where a kind goes ("in the small
// brown bin"). In the language the host types in; the other languages get theirs by the translation, as any text. Typed with
// no article, only the name is known and the guide keeps to it (rule 16). Pure: the maker pastes this file (build.py,
// RUB_WORDS) so the editor and the tests read one rule.
const ARTICLES = { en: ['the'], es: ['el', 'la', 'los', 'las'], fr: ['le', 'la', 'les'], ca: ['el', 'la', 'els', 'les'], de: ['der', 'die', 'das'], nl: ['de', 'het'] };
const ELIDED = { fr: true, ca: true };   // l'
// "in" + the bin. Catalan joins a + el; German puts a masculine bin in the accusative (der gelbe Sack: in den gelben Sack).
const INTO = {
  en: (art, rest) => `in ${art} ${rest}`, es: (art, rest) => `en ${art} ${rest}`, nl: (art, rest) => `in ${art} ${rest}`,
  fr: (art, rest) => art === "l'" ? `dans l'${rest}` : `dans ${art} ${rest}`,
  ca: (art, rest) => art === 'el' ? `al ${rest}` : art === 'els' ? `als ${rest}` : art === "l'" ? `a l'${rest}` : `a ${art} ${rest}`,
  de: (art, rest) => { if (art !== 'der') return `in ${art} ${rest}`;
    const w = rest.split(' '); return `in den ${w.map((x, i) => i < w.length - 1 && /e$/.test(x) ? x + 'n' : x).join(' ')}`; }
};
export function binForms(typed, lang) {
  const s = String(typed || '').replace(/\s+/g, ' ').trim(), none = { name: s, the: '', in: '' };
  const arts = ARTICLES[lang]; if (!arts || !s) return none;
  let art = '', rest = '';
  const m = s.match(/^(\S+) (.+)$/);
  if (m && arts.includes(m[1].toLowerCase())) { art = m[1].toLowerCase(); rest = m[2]; }
  else if (ELIDED[lang] && /^l['’]\S/i.test(s)) { art = "l'"; rest = s.slice(2); }
  if (!art) return none;
  // German: a name said without its article takes the strong ending (der gelbe Sack: gelber Sack; das kleine Fass: kleines Fass).
  const end = lang === 'de' && { der: 'r', das: 's' }[art], w = rest.split(' ');
  const name = end ? w.map((x, i) => i < w.length - 1 && /e$/.test(x) ? x + end : x).join(' ') : rest;
  return { name, the: art === "l'" ? `l'${rest}` : `${art} ${rest}`, in: INTO[lang](art, rest) };
}
