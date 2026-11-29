-- Longbox: automatic catalog matching.
--
-- When a member adds a book, Longbox tries to match its series to the catalog
-- by itself, so the missing issues show up without the member searching.
-- A match made that way is marked, so the site can say so.

alter table public.series_runs
  add column auto_matched boolean not null default false;

-- Series whose catalog match the member removed. Longbox does not match
-- these again by itself; the member can still pick a series by hand.
create table public.series_match_declines (
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (owner_id, title_key)
);

alter table public.series_match_declines enable row level security;

create policy "Members can see the matches they removed"
  on public.series_match_declines for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can record a match they removed"
  on public.series_match_declines for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can clear a match they removed"
  on public.series_match_declines for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.series_match_declines from anon;
