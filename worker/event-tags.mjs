// The tags an automatic event may gain when the events search finds it again (8 Dec 2026): "kidsfun" and "dogs", the two
// filters of Things to do that the Local events page offers too (Yohann, 29 Oct 2026: "add the same filters to Local
// events (kids especially, and dogs)"; engine/src/feats.js, the one list). The search may give them only when a source
// says so (guide-worker.mjs EVENT_SHAPE); a later search that finds what an earlier one did not adds it. A tag is never
// removed (a search that did not find the source has not shown the event is not for children), and the host's own events are never
// touched (mergeEvents skips them before this). Pure: called by mergeEvents in guide-worker.mjs, tested in
// worker/test/event-tags.test.mjs.
import { TAG_FEATS } from '../engine/src/feats.js';

export const EV_TAGS = Object.keys(TAG_FEATS);   // kidsfun, dogs
// same: an automatic event already in the file; f: the same event found again. Returns the tags added (none: []).
export function gainTags(same, f) {
  if (!same || !same.auto || !f || !Array.isArray(f.tags)) return [];
  const had = Array.isArray(same.tags) ? same.tags : [];
  const add = EV_TAGS.filter(k => f.tags.includes(k) && !had.includes(k));
  if (add.length) same.tags = [...had, ...add];
  return add;
}
