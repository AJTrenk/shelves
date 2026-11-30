-- Longbox: series a member is not collecting.
--
-- A member can own books from a series without wanting the rest of it. A
-- series listed here keeps its books, but Longbox stops counting its missing
-- issues, stops matching it to the catalog, and leaves it out of the release
-- calendar.

create table public.series_skips (
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 120),
  created_at timestamptz not null default now(),
  primary key (owner_id, title_key)
);

alter table public.series_skips enable row level security;

create policy "Members can see the series they are not collecting"
  on public.series_skips for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can stop collecting a series"
  on public.series_skips for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can start collecting a series again"
  on public.series_skips for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.series_skips from anon, authenticated;
grant select, insert, delete on public.series_skips to authenticated;

-- Which front photos have been checked for being the right way up. An admin
-- can have the site look at every saved cover and stand up the ones lying on
-- their side; each is looked at once.
alter table public.books
  add column photo_checked_at timestamptz;
