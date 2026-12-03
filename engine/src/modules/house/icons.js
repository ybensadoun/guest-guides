// The icons of the house page's facts (house-page.json highlights[].icon; README.md rule 23): three of the house guide's
// and a view of the hills. The one table: page.js draws them, the maker's picker of a fact's icon is pasted from it by
// onboarding-site/src/build.py (keep each entry on one line, as "key: GUIDE_ICON.x" or "key: GI('...')").
import { GI } from '../../ui.js';
import { GUIDE_ICON } from '../info/icons.js';

export const FACT_ICON = {
  pool: GUIDE_ICON.pool,
  flame: GUIDE_ICON.flame,
  desk: GUIDE_ICON.box,
  view: GI('<path d="M2 20l7-11 4 6 3-4 6 9z"/><circle cx="17" cy="6" r="2"/>'),
};
