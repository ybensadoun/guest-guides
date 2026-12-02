// The small table behind the language a guide opens in (engine/src/lang-pick.js), made from Unicode CLDR's own data so
// the rule is the standard one and not ours (Yohann, 2 Dec 2026: "these should be rules that already exist").
//   node engine/scripts/lang-table.mjs [--check]
// Reads two files of the cldr-json release in the cache (CLDR_CACHE, default ~/.cache/guest-guides/cldr/<version>/:
// languageMatching.json, territoryInfo.json, from github.com/unicode-org/cldr-json, cldr-json/cldr-core/supplemental/);
// it never downloads. Writes engine/src/lang-table.js (committed): nothing is asked of anyone when a guest opens a guide.
// By hand, when Unicode publishes a release (about twice a year) or the engine gets a language; a rerun on the same
// files changes nothing. --check writes nothing and fails when the committed table differs.
// Licence: Unicode License V3; its notice is engine/src/lang-table.LICENSE.txt and is copied into every guide's licenses.txt.
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';

const HERE = dirname(fileURLToPath(import.meta.url)), SRC = join(HERE, '..', 'src'), OUT = join(SRC, 'lang-table.js');
const VERSION = '49.0.0';
const MAIN_SHARE = 50;   // a language half the country uses is one of its main ones, official or not
const OTHER_SHARE = 5;   // under this share a language is not offered as "the country's other language"
const OFFICIAL = new Set(['official', 'de_facto_official']);   // not official_regional: Catalan in Spain is not Spain's main language

// What the table is made of, from the two files' own content (exported for the tests, which give made-up files of the same shape).
export function makeTable(matching, territories, langs) {
  const T = [...langs].sort(), has = l => T.includes(l), plain = s => /^[a-z]{2,3}$/.test(s || '');
  // Each language's reach: its speakers over every country (population x share).
  const reach = Object.fromEntries(T.map(l => [l, 0]));
  const regions = {};
  for (const [cc, info] of Object.entries(territories.supplemental.territoryInfo)) {
    if (!/^[A-Z]{2}$/.test(cc)) continue;
    const pop = Number(info._population) || 0, rows = [];
    for (const [l, v] of Object.entries(info.languagePopulation || {})) {
      if (!has(l)) continue;
      const share = Number(v._populationPercent) || 0;
      reach[l] += pop * share / 100;
      rows.push({ l, share, main: OFFICIAL.has(v._officialStatus) || share >= MAIN_SHARE });
    }
    rows.sort((a, b) => b.share - a.share || a.l.localeCompare(b.l));
    const main = rows.filter(r => r.main).map(r => r.l), other = rows.filter(r => !r.main && r.share >= OTHER_SHARE).map(r => r.l);
    if (main.length || other.length) regions[cc] = main.join(',') + '|' + other.join(',');
  }
  const byReach = [...T].sort((a, b) => reach[b] - reach[a] || a.localeCompare(b));
  // Close languages: CLDR's languageMatch rules between two plain languages ("a reader of ca understands es"), nearest first,
  // the most used first at the same distance. Rules on scripts, regions and wildcards are not ours to use here.
  const near = {};
  for (const r of matching.supplemental.languageMatching['written-new'].languageMatch) {
    const add = (from, to) => { if (plain(from) && has(to) && from !== to) (near[from] = near[from] || []).push({ l: to, d: Number(r._distance) }); };
    add(r._desired, r._supported);
    if (!r._oneway) add(r._supported, r._desired);
  }
  const close = Object.fromEntries(Object.keys(near).sort().map(k => [k, [...new Map(near[k].sort((a, b) => a.d - b.d || byReach.indexOf(a.l) - byReach.indexOf(b.l)).map(x => [x.l, x])).keys()].join(',')]));
  return {
    cldr: String(matching.supplemental.version._cldrVersion),
    langs: T, reach: byReach, close, regions,
  };
}

// The file as written: a module with one constant, so the guide, the tests and the maker's page (build.py pastes it) read the same.
const HEAD = `// Made by engine/scripts/lang-table.mjs from Unicode CLDR (languageMatching, territoryInfo). Never edited by hand.
// langs: the engine's languages, the only ones named here. close: a language and the languages its readers understand,
// nearest first. regions: a country and its languages among ours, "main|other", each most used first (main: official for
// the whole country or used by half of it; other: by at least 5 in 100). reach: our languages, most speakers first.
// Read by engine/src/lang-pick.js. Data: Copyright © Unicode, Inc., Unicode License V3 (lang-table.LICENSE.txt).
`;
const text = t => HEAD + 'export const LANG_TABLE = ' + JSON.stringify(t, null, 1) + ';\n';

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dir = process.env.CLDR_CACHE || join(homedir(), '.cache', 'guest-guides', 'cldr', VERSION);
  const read = f => { const p = join(dir, f); if (!existsSync(p)) { console.error(`Missing ${p}: put cldr-json ${VERSION}'s ${f} there (this script never downloads).`); process.exit(1); } return JSON.parse(readFileSync(p, 'utf8')); };
  const langs = readdirSync(join(SRC, 'i18n')).filter(f => /^[a-z]{2}\.json$/.test(f)).map(f => f.slice(0, 2));
  const out = text(makeTable(read('languageMatching.json'), read('territoryInfo.json'), langs));
  if (process.argv.includes('--check')) {
    if (!existsSync(OUT) || readFileSync(OUT, 'utf8') !== out) { console.error('engine/src/lang-table.js is not what the CLDR files make: run node engine/scripts/lang-table.mjs'); process.exit(1); }
    console.log('Language table OK');
  } else { writeFileSync(OUT, out); console.log(`engine/src/lang-table.js written (${out.length} bytes)`); }
}
