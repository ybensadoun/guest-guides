// The plans for the worker: does this house's plan include this paid work? (engine/src/PLANS-README.md). The engine's
// own rule (engine/src/plans.js) and its one table (engine/src/plans.json), never a copy, and no plan named here: a job's
// kind is asked, the table answers (a feature's `jobs`). The house comes from the database with the worker's own access
// (public.house_plan, worker/plans.sql).
//   const P = await planOfGuide(rest, guideId);   P.job('find-todo')   P.has('<feature>')   P.limit('<feature>')
// Nothing here can stop work by mistake: no answer from the database, a database that does not know the plans yet, or
// plans that are off (the owner's master switch): the house has everything.
import { readFileSync } from 'node:fs';
import { plFor } from '../engine/src/plans.js';

export const TABLE = JSON.parse(readFileSync(new URL('../engine/src/plans.json', import.meta.url), 'utf8'));
// What a job refused for its plan says (the maker never queues one: this is for a request made around it).
export const NOT_IN_PLAN = 'Not included in this house’s plan';

// The house as the database says it ({ on, plan, how, until }), or null.
export async function readHouse(rest, guideId) {
  try { const r = await rest('/rest/v1/guides?select=house_plan&id=eq.' + encodeURIComponent(guideId)); return (r && r[0] && r[0].house_plan) || null; }
  catch (e) { return null; }
}
export const planFor = (house, table = TABLE, now) => plFor(table, house, now);
export const planOfGuide = async (rest, guideId, table = TABLE, now) => planFor(await readHouse(rest, guideId), table, now);
