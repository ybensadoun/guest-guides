// The plans' part of the database (worker/plans.sql), run on a copy of Postgres in memory (PGlite): never the real
// database. What it proves: applying it changes nothing for any guide; a host cannot give their own house a plan, by a
// change, by a new house or by calling the functions; the server's key writes a plan; a plan past its end is gone by
// itself; the owner alone turns the plans on, and alone puts one of his own houses on a test plan.
//   one-time setup: npm i --no-save @electric-sql/pglite, or PGLITE=<a folder that holds it> (without it these tests
//   are skipped, and say so)
//   node --test worker/test/plans-sql.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
let PGlite = null;
try { ({ PGlite } = await import('@electric-sql/pglite')); }
catch { try { if (process.env.PGLITE) ({ PGlite } = await import(pathToFileURL(resolve(process.env.PGLITE, 'node_modules/@electric-sql/pglite/dist/index.js')).href)); } catch { /* skipped below */ } }
const skip = PGlite ? false : 'PGlite is not installed (npm i --no-save @electric-sql/pglite)';
const SQL = readFileSync(resolve(HERE, '../plans.sql'), 'utf8');

// What the real database has around the plans, cut down to what plans.sql touches (read on 11 Dec 2026): the accounts,
// the houses with their rules (a host reads and writes their own rows, every column), the owner, the site's roles,
// "who is signed in", and get_published_guide as it was.
const AROUND = `
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
  create table public.guides (id uuid primary key default gen_random_uuid(), owner uuid references auth.users (id) on delete cascade, slug text, status text default 'draft',
    origin text default 'generated', content jsonb default '{}', theme jsonb default '{}', answers jsonb default '{}', updated_at timestamptz default now());
  alter table public.guides enable row level security;
  grant usage on schema public to anon, authenticated, service_role;
  grant all on table public.guides to anon, authenticated, service_role;
  create policy "owner reads own guides" on public.guides for select to authenticated using ((select auth.uid()) = owner);
  create policy "owner creates own guides" on public.guides for insert to authenticated with check ((select auth.uid()) = owner and status = 'draft');
  create policy "owner updates own guides" on public.guides for update to authenticated using ((select auth.uid()) = owner) with check ((select auth.uid()) = owner);
  create table public.owners (user_id uuid primary key references auth.users (id) on delete cascade);
  alter table public.owners enable row level security;
  revoke all on table public.owners from anon, authenticated;
  create function public.is_owner() returns boolean language sql stable security definer set search_path = '' as $$
    select exists (select 1 from public.owners o where o.user_id = (select auth.uid())); $$;
  grant execute on function public.is_owner() to anon, authenticated;
  create function public.get_published_guide(p_slug text) returns jsonb language sql stable security definer set search_path = '' as $$
    select jsonb_build_object('content', g.content, 'theme', g.theme) from public.guides g where g.slug = lower(p_slug) and g.status = 'published' limit 1 $$;
  grant execute on function public.get_published_guide(text) to anon, authenticated;
`;
const BOSS = '00000000-0000-4000-8000-000000000001', HOST = '00000000-0000-4000-8000-000000000002', OTHER = '00000000-0000-4000-8000-000000000003';
const G_BOSS = '10000000-0000-4000-8000-000000000001', G_HOST = '10000000-0000-4000-8000-000000000002', G_HOST2 = '10000000-0000-4000-8000-000000000003', G_OTHER = '10000000-0000-4000-8000-000000000004';

async function fresh() {
  const db = new PGlite();
  await db.exec(AROUND);
  await db.exec(`insert into auth.users (id) values ('${BOSS}'), ('${HOST}'), ('${OTHER}');
    insert into public.owners values ('${BOSS}');
    insert into public.guides (id, owner, slug, status, content, theme) values
      ('${G_BOSS}', '${BOSS}', 'the-test-house', 'published', '{"site":{"name":"Test"}}', '{"world":"sea"}'),
      ('${G_HOST}', '${HOST}', 'house-one', 'published', '{"site":{"name":"One"}}', '{}'),
      ('${G_HOST2}', '${HOST}', 'house-two', 'draft', '{}', '{}'),
      ('${G_OTHER}', '${OTHER}', 'house-three', 'published', '{"site":{"name":"Three"}}', '{}');`);
  await db.exec(SQL);
  return db;
}
// Run as a host signed in on the site (a visitor when uid is null), as the server's key, then come back.
async function as(db, who, fn) {
  const role = who === 'server' ? 'service_role' : who ? 'authenticated' : 'anon';
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${who && who !== 'server' ? who : ''}', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false);`); }
}
const one = async (db, q, p) => (await db.query(q, p)).rows[0];
const plan = async (db, id) => one(db, 'select plan, plan_until, plan_how, plan_test, public.house_plan(g) as house from public.guides g where id = $1', [id]);
const refused = async p => { try { await p; return false; } catch (e) { return e.message; } };
const NOTHING = { on: false, plan: null, how: null, until: null };

test('applying it changes nothing: no house has a plan, the switch is off, guests get the same guide', { skip }, async () => {
  const db = await fresh();
  for (const id of [G_BOSS, G_HOST, G_HOST2, G_OTHER]) assert.deepEqual((await plan(db, id)).house, NOTHING);
  assert.equal((await one(db, 'select is_on from public.plans_switch')).is_on, false);
  const g = await as(db, null, () => one(db, `select public.get_published_guide('House-One') r`));
  assert.deepEqual(g.r, { content: { site: { name: 'One' } }, theme: {}, plan: { on: false, plan: null, how: null } });
  assert.equal((await as(db, null, () => one(db, `select public.get_published_guide('house-two') r`))).r, null, 'a draft is still not handed to guests');
  await db.exec(SQL);   // applied a second time: nothing breaks, nothing is reset
  assert.equal((await one(db, 'select count(*)::int n from public.plans_switch')).n, 1);
});

test('a host cannot give their own house a plan', { skip }, async () => {
  const db = await fresh();
  // by changing the row, alone or with something else
  await as(db, HOST, () => db.query(`update public.guides set plan = 'anything', plan_until = now() + interval '9 years', plan_how = 'gift', plan_test = true where id = $1`, [G_HOST]));
  await as(db, HOST, () => db.query(`update public.guides set slug = 'renamed', plan = 'anything' where id = $1`, [G_HOST]));
  const p = await plan(db, G_HOST);
  assert.deepEqual([p.plan, p.plan_until, p.plan_how, p.plan_test], [null, null, null, false]);
  assert.equal((await one(db, 'select slug from public.guides where id = $1', [G_HOST])).slug, 'renamed', 'the rest of a host\'s change still goes through');
  // by making a new house that starts with one
  await as(db, HOST, () => db.query(`insert into public.guides (owner, slug, plan, plan_how, plan_test) values ($1, 'brand-new', 'anything', 'paid', true)`, [HOST]));
  const n = await one(db, `select plan, plan_how, plan_test from public.guides where slug = 'brand-new'`);
  assert.deepEqual([n.plan, n.plan_how, n.plan_test], [null, null, false]);
  // by calling what the server calls, or by turning the plans on or off
  assert.match(await as(db, HOST, () => refused(db.query(`select public.set_house_plan($1, 'anything', null, 'paid')`, [G_HOST]))), /permission denied/);
  assert.match(await as(db, HOST, () => refused(db.query(`select public.set_host_plan($1, 'anything', null, 'paid')`, [HOST]))), /permission denied/);
  assert.match(await as(db, HOST, () => refused(db.query(`select public.set_test_plan($1, 'anything')`, [G_HOST]))), /Only the owner/);
  assert.match(await as(db, null, () => refused(db.query(`select public.set_test_plan($1, 'anything')`, [G_HOST]))), /permission denied/);
  await as(db, HOST, () => db.query('update public.plans_switch set is_on = true'));
  assert.equal((await one(db, 'select is_on from public.plans_switch')).is_on, false);
  assert.match(await as(db, HOST, () => refused(db.query('delete from public.plans_switch'))), /permission denied/);
  assert.match(await as(db, HOST, () => refused(db.query('insert into public.plans_switch (id, is_on) values (true, true)'))), /permission denied/);
  // a plan the server gave stays through a host's later changes
  await as(db, 'server', () => db.query(`select public.set_house_plan($1, 'some-plan', null, 'paid')`, [G_HOST]));
  await as(db, HOST, () => db.query(`update public.guides set plan = null, plan_how = null, content = '{"site":{"name":"Edited"}}' where id = $1`, [G_HOST]));
  assert.deepEqual([(await plan(db, G_HOST)).plan, (await plan(db, G_HOST)).plan_how], ['some-plan', 'paid']);
});

test('the server\'s key writes a plan: one house, or every house of a host', { skip }, async () => {
  const db = await fresh();
  const end = '2028-01-01T00:00:00.000Z';
  await as(db, 'server', () => db.query(`select public.set_house_plan($1, 'some-plan', $2, 'trial')`, [G_HOST, end]));
  let p = await plan(db, G_HOST);
  assert.deepEqual([p.plan, p.plan_how, new Date(p.plan_until).toISOString()], ['some-plan', 'trial', end]);
  assert.deepEqual([p.house.on, p.house.plan, p.house.how], [false, 'some-plan', 'trial'], 'the plans are off: the house says its plan, and is not on');
  // one plan for all of a host's houses, but a house free for good
  await as(db, 'server', () => db.query(`select public.set_house_plan($1, null, null, 'gift')`, [G_HOST2]));
  const n = await as(db, 'server', () => one(db, `select public.set_host_plan($1, 'other-plan', $2, 'paid') n`, [HOST, end]));
  assert.equal(n.n, 1);
  assert.deepEqual([(await plan(db, G_HOST)).plan, (await plan(db, G_HOST)).plan_how], ['other-plan', 'paid']);
  assert.deepEqual([(await plan(db, G_HOST2)).plan, (await plan(db, G_HOST2)).plan_how], [null, 'gift']);
  assert.equal((await plan(db, G_OTHER)).plan, null, 'another host\'s house is not touched');
  assert.ok(await refused(db.query(`select public.set_house_plan($1, 'Not An Id', null, 'paid')`, [G_HOST])), 'a plan\'s id has a shape');
  assert.ok(await refused(db.query(`select public.set_house_plan($1, 'some-plan', null, 'stolen')`, [G_HOST])), 'how: trial, paid or gift');
});

test('a plan past its end is gone by itself, with no job to run', { skip }, async () => {
  const db = await fresh();
  await db.query(`select public.set_house_plan($1, 'some-plan', now() - interval '1 minute', 'paid')`, [G_HOST]);
  const p = await plan(db, G_HOST);
  assert.equal(p.plan, 'some-plan', 'the column keeps what was written');
  assert.equal(p.house.plan, null, 'the house no longer has it');
  await db.query(`select public.set_house_plan($1, 'some-plan', now() + interval '1 day', 'paid')`, [G_HOST]);
  assert.equal((await plan(db, G_HOST)).house.plan, 'some-plan');
});

test('the owner alone turns the plans on, for every house at once', { skip }, async () => {
  const db = await fresh();
  await as(db, BOSS, () => db.query('update public.plans_switch set is_on = true, updated_at = now()'));
  assert.equal((await one(db, 'select is_on from public.plans_switch')).is_on, true);
  for (const id of [G_BOSS, G_HOST, G_OTHER]) assert.equal((await plan(db, id)).house.on, true);
  assert.equal((await as(db, null, () => one(db, `select public.get_published_guide('house-one') r`))).r.plan.on, true);
  assert.equal((await as(db, null, () => one(db, 'select is_on from public.plans_switch'))).is_on, true, 'everybody may read the switch');
  await as(db, BOSS, () => db.query('update public.plans_switch set is_on = false'));
  assert.equal((await plan(db, G_HOST)).house.on, false);
});

test('the owner alone puts one of his own houses on a test plan, while the plans are off', { skip }, async () => {
  const db = await fresh();
  const r = await as(db, BOSS, () => one(db, `select public.set_test_plan($1, 'some-plan') r`, [G_BOSS]));
  assert.deepEqual(r.r, { on: true, plan: 'some-plan', how: null, until: null });
  assert.equal((await plan(db, G_HOST)).house.on, false, 'no other house follows a plan');
  assert.deepEqual((await as(db, null, () => one(db, `select public.get_published_guide('the-test-house') r`))).r.plan, { on: true, plan: 'some-plan', how: null });
  await as(db, BOSS, () => db.query(`select public.set_test_plan($1, 'other-plan')`, [G_BOSS]));
  assert.equal((await plan(db, G_BOSS)).plan, 'other-plan');
  assert.match(await as(db, BOSS, () => refused(db.query(`select public.set_test_plan($1, 'some-plan')`, [G_HOST]))), /Not one of your houses/);
  // a test never overwrites a real plan, and one plan for all a host's houses never overwrites a test
  await db.query(`select public.set_host_plan($1, 'real-plan', null, 'paid')`, [BOSS]);
  assert.equal((await plan(db, G_BOSS)).plan, 'other-plan');
  await as(db, BOSS, () => db.query(`select public.set_test_plan($1, null)`, [G_BOSS]));
  assert.deepEqual((await plan(db, G_BOSS)).house, NOTHING, 'taken off the test: everything again');
  await db.query(`select public.set_house_plan($1, 'real-plan', null, 'paid')`, [G_BOSS]);
  assert.match(await as(db, BOSS, () => refused(db.query(`select public.set_test_plan($1, 'some-plan')`, [G_BOSS]))), /real plan/);
});

test('a host reads their own house\'s plan, never another host\'s', { skip }, async () => {
  const db = await fresh();
  await db.query(`select public.set_house_plan($1, 'some-plan', null, 'paid')`, [G_OTHER]);
  const rows = (await as(db, HOST, () => db.query('select slug, public.house_plan(g) as house from public.guides g order by slug'))).rows;
  assert.deepEqual(rows.map(r => r.slug), ['house-one', 'house-two']);
  assert.equal((await as(db, null, () => db.query('select public.house_plan(g) from public.guides g'))).rows.length, 0);
});
