-- Longbox: the release calendar.
--
-- New comics come out weekly. The site fetches each coming week's releases
-- from the Metron comic database (metron.cloud, CC BY-SA 4.0) at most twice a
-- day and keeps them here, one row per week, so every member's dashboard
-- reads the same saved copy instead of asking Metron again.

create table public.release_weeks (
  week_start date primary key,              -- the Monday of the week
  checked_at timestamptz not null default now(),   -- last time the site tried to fetch it
  fetched_at timestamptz,                   -- last time that worked; null if never
  -- [{ s: series name, k: series key, y: year the series began, n: issue number, d: in-store date }]
  issues jsonb not null default '[]'
);

alter table public.release_weeks enable row level security;

-- Release dates are public information: any member may read them.
create policy "Members can read the release calendar"
  on public.release_weeks for select to authenticated
  using (true);

revoke all on public.release_weeks from anon, authenticated;
grant select on public.release_weeks to authenticated;

-- Marks a week as being fetched now, and says whether the caller should go
-- ahead. False when another request fetched or tried it in the last 12 hours,
-- so many members opening their dashboards cause one fetch, not many.
create function public.claim_release_week(p_week date)
returns boolean
language sql
security definer
set search_path = ''
as $$
  with claimed as (
    insert into public.release_weeks (week_start, checked_at) values (p_week, now())
    on conflict (week_start) do update set checked_at = now()
      where public.release_weeks.checked_at < now() - interval '12 hours'
    returning 1
  )
  select exists (select 1 from claimed);
$$;

revoke execute on function public.claim_release_week(date) from public, anon, authenticated;
grant execute on function public.claim_release_week(date) to service_role;
