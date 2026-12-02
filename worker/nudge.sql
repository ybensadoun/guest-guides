-- The reminder emails' part of the database (worker/nudge.mjs). Applied on 2 Dec 2026 on Yohann's yes ("Yes, build it"),
-- as the migration nudge_email_prefs.
-- email_prefs: one row per account that has been emailed: a random token for its unsubscribe link, and when it said stop.
-- Nobody reads or writes it through the site; the worker uses the service key, the unsubscribe page only calls
-- email_unsubscribe(token), which answers yes when the token was known. Deleting the account deletes the row.
create table public.email_prefs (
  user_id uuid primary key references auth.users (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.email_prefs enable row level security;
revoke all on table public.email_prefs from anon, authenticated;

create function public.email_unsubscribe(t uuid) returns boolean
language sql volatile security definer set search_path = '' as $$
  with u as (
    update public.email_prefs set unsubscribed_at = coalesce(unsubscribed_at, now()) where token = t returning 1
  ) select exists (select 1 from u);
$$;
revoke all on function public.email_unsubscribe(uuid) from public;
grant execute on function public.email_unsubscribe(uuid) to anon, authenticated;

-- 2 Dec 2026, migration nudge_email_prefs_kinds: reminders can be stopped alone (off: {'reminders'}), and why every
-- email stopped (reason: unsubscribed, bounced, complained). email_unsubscribe(token, 'reminders' | 'all').
alter table public.email_prefs add column off text[] not null default '{}', add column reason text;
drop function public.email_unsubscribe(uuid);
create function public.email_unsubscribe(t uuid, k text default 'all') returns boolean
language sql volatile security definer set search_path = '' as $$
  with u as (
    update public.email_prefs set
      unsubscribed_at = case when k = 'all' then coalesce(unsubscribed_at, now()) else unsubscribed_at end,
      off = case when k = 'reminders' and not ('reminders' = any(off)) then off || array['reminders'] else off end,
      reason = case when k = 'all' then coalesce(reason, 'unsubscribed') else reason end
    where token = t and k in ('all', 'reminders') returning 1
  ) select exists (select 1 from u);
$$;
revoke all on function public.email_unsubscribe(uuid, text) from public;
grant execute on function public.email_unsubscribe(uuid, text) to anon, authenticated;
