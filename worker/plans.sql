-- The plans in the database (engine/src/PLANS-README.md; the Tiering and pricing conversation owns this file).
-- NOT APPLIED. To apply as one migration (plans_columns_switch_functions), on Yohann's own yes, BEFORE the code that reads
-- it goes to main: the maker and the guide ask for `house_plan` with the guide's row.
-- What is in the public repo here: the shape only. Which house is on which plan is in the database; no plan is named in
-- this file (the table of plans is engine/src/plans.json, read by the code, never copied here).
--
-- What it adds
--   1. Four columns on guides: plan, plan_until, plan_how, plan_test. A house stores only this, never a list of features.
--   2. A guard: a host's own writes never change them (insert or update through the site).
--   3. The master switch: one row, read by everybody, written by the owner alone. Off when created.
--   4. house_plan(guides): the house as the one question reads it, { on, plan, how, until }. A plan past its end is
--      already taken out here, so no job has to run at that hour.
--   5. get_published_guide: the same answer as before, plus "plan" (the house, without its end date).
--   6. set_house_plan and set_host_plan: the only way a plan is written, for the server's key only (Payments).
--   7. set_test_plan: the owner alone puts one of his own test houses on a plan, or takes it off.
-- Nothing changes for any guide when this is applied: every plan is empty and the switch is off, so every house has
-- everything (engine/src/plans.js plOf).

-- 1. The columns. plan: an id of the table (its shape only is checked here: the table may gain or rename plans).
--    plan_how: how the house got its plan: trial (the free month), paid, gift (free for good, PLANS.md reading 12; the
--    highest plan of the table, whatever `plan` says). plan_test: one of the owner's test houses, which follows its plan
--    while the master switch is off.
alter table public.guides
  add column if not exists plan text check (plan is null or plan ~ '^[a-z][a-z0-9-]{0,30}$'),
  add column if not exists plan_until timestamptz,
  add column if not exists plan_how text check (plan_how is null or plan_how in ('trial', 'paid', 'gift')),
  add column if not exists plan_test boolean not null default false;

-- 2. The guard. A host writes their own row through the site as the role "authenticated" (a visitor as "anon"): for them
--    a new house starts with no plan, and a change keeps what was there. The functions below run as their owner and the
--    server's key as "service_role": they pass. (The same idea as guard_guide_status for origin and owner.)
create or replace function public.guard_guide_plan() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.plan := null; new.plan_until := null; new.plan_how := null; new.plan_test := false;
    else
      new.plan := old.plan; new.plan_until := old.plan_until; new.plan_how := old.plan_how; new.plan_test := old.plan_test;
    end if;
  end if;
  return new;
end $$;
revoke all on function public.guard_guide_plan() from public, anon, authenticated;
drop trigger if exists guides_guard_plan on public.guides;
create trigger guides_guard_plan before insert or update on public.guides
  for each row execute function public.guard_guide_plan();

-- 3. The master switch. One row for good (the check on id). While is_on is false every house has everything, except the
--    owner's test houses. Everybody may read it (it says nothing private); the owner alone changes it:
--      update public.plans_switch set is_on = true, updated_at = now();
create table if not exists public.plans_switch (
  id boolean primary key default true check (id),
  is_on boolean not null default false,
  updated_at timestamptz not null default now()
);
insert into public.plans_switch (id, is_on) values (true, false) on conflict (id) do nothing;
alter table public.plans_switch enable row level security;
revoke all on table public.plans_switch from anon, authenticated;
grant select on table public.plans_switch to anon, authenticated;
grant update (is_on, updated_at) on table public.plans_switch to authenticated;
drop policy if exists "everybody reads the plans switch" on public.plans_switch;
create policy "everybody reads the plans switch" on public.plans_switch for select to anon, authenticated using (true);
drop policy if exists "the owner turns the plans on and off" on public.plans_switch;
create policy "the owner turns the plans on and off" on public.plans_switch for update to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));

-- 4. The house as the one question reads it. Asked with a guide's row by the maker and the guide
--    (/rest/v1/guides?select=...,house_plan) and by the worker; a host reads it for their own houses only (the row's own
--    rule). on: the plans apply to this house. plan: empty once past its end.
create or replace function public.house_plan(g public.guides) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object(
    'on', g.plan_test or coalesce((select s.is_on from public.plans_switch s), false),
    'plan', case when g.plan_until is null or g.plan_until > now() then g.plan end,
    'how', g.plan_how,
    'until', g.plan_until);
$$;
revoke all on function public.house_plan(public.guides) from public;
grant execute on function public.house_plan(public.guides) to anon, authenticated, service_role;

-- 5. What guests are handed: as before, plus the house's plan (not its end date, which is the host's own business). The
--    guide's own code leaves out what the plan does not include (engine/src/plans.js plShow).
create or replace function public.get_published_guide(p_slug text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('content', g.content, 'theme', g.theme, 'plan', public.house_plan(g) - 'until')
  from public.guides g
  where g.slug = lower(p_slug) and g.status = 'published'
  limit 1
$$;

-- 6. Writing a plan: the server's key only (the payment function, the worker). Payments calls these and writes the
--    columns in no other way. p_plan: an id of the table, or null for none; p_until: its end, or null for no end;
--    p_how: trial, paid or gift. set_host_plan: the same plan on every house of one host ("whatever plan they decide to
--    use will apply to all of their houses", Yohann, 11 Dec 2026), but the houses that are free for good.
create or replace function public.set_house_plan(p_guide uuid, p_plan text, p_until timestamptz, p_how text) returns void
language sql security definer set search_path = '' as $$
  update public.guides set plan = p_plan, plan_until = p_until, plan_how = p_how where id = p_guide;
$$;
create or replace function public.set_host_plan(p_owner uuid, p_plan text, p_until timestamptz, p_how text) returns integer
language sql security definer set search_path = '' as $$
  with done as (
    update public.guides set plan = p_plan, plan_until = p_until, plan_how = p_how
     where owner = p_owner and plan_how is distinct from 'gift' and not plan_test
    returning 1)
  select count(*)::integer from done;
$$;
revoke all on function public.set_house_plan(uuid, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.set_host_plan(uuid, text, timestamptz, text) from public, anon, authenticated;
grant execute on function public.set_house_plan(uuid, text, timestamptz, text) to service_role;
grant execute on function public.set_host_plan(uuid, text, timestamptz, text) to service_role;

-- 7. The owner's test houses: one of his own houses follows the plan he names, with no end, while the master switch is
--    off; null takes the house off the test (it has everything again). Refused for anybody else, for a house that is not
--    his, and for a house that has a real plan (a free month or a paid year): a test never overwrites a payment.
create or replace function public.set_test_plan(p_guide uuid, p_plan text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare g public.guides;
begin
  if not public.is_owner() then raise exception 'Only the owner sets a test plan' using errcode = '42501'; end if;
  select * into g from public.guides where id = p_guide and owner = (select auth.uid());
  if not found then raise exception 'Not one of your houses' using errcode = 'P0001'; end if;
  if g.plan_how is not null and not g.plan_test then raise exception 'This house has a real plan' using errcode = 'P0001'; end if;
  update public.guides set plan = p_plan, plan_until = null, plan_how = null, plan_test = (p_plan is not null) where id = p_guide returning * into g;
  return public.house_plan(g);
end $$;
revoke all on function public.set_test_plan(uuid, text) from public, anon;
grant execute on function public.set_test_plan(uuid, text) to authenticated;
