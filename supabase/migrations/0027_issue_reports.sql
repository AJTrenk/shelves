-- Longbox: members report a problem from any page, and the reports wait in a
-- queue for the admin.
--
-- This migration only adds.

create table public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- The page the member was on, as a path: "/series?open=iron%20man".
  page text not null check (char_length(page) between 1 and 300),
  body text not null check (char_length(body) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'done')),
  created_at timestamptz not null default now(),
  done_at timestamptz
);

create index issue_reports_queue_idx on public.issue_reports (status, created_at desc);

alter table public.issue_reports enable row level security;

-- A member files reports as themselves and can read their own. Nobody but the
-- server changes or removes one: the admin closes it from the dashboard.
revoke all on public.issue_reports from anon, authenticated;
grant select, insert on public.issue_reports to authenticated;

create policy "Members file their own reports" on public.issue_reports
  for insert to authenticated
  with check (reporter_id = (select auth.uid()) and status = 'open' and done_at is null);

create policy "Members read their own reports" on public.issue_reports
  for select to authenticated
  using (reporter_id = (select auth.uid()));
