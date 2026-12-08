// The tags guests can filter by that a place and an event share (Yohann, 29 Oct 2026: "Kids and dogs as filters, not
// sections ... add the same filters to Local events (kids especially, and dogs), and let hosts tag their own places with
// them in the editor"). One test per tag, written once: the lists of places (modules/places/plan.js FEATS), Local events
// (modules/events/plan.js EV_FEATS, 8 Dec 2026) and the worker, which lets an automatic event gain them later
// (worker/event-tags.mjs). Pure, no imports.
export const hasTag = (x, k) => (x?.tags || []).includes(k);
export const TAG_FEATS = { kidsfun: x => hasTag(x, 'kidsfun'), dogs: x => hasTag(x, 'dogs') };
