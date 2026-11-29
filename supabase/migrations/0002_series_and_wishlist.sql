-- Longbox: collection tracking. Adds the run a member is collecting for a
-- series (so missing issues can be worked out) and a wishlist.
--
-- `title_key` is the series title in a plain form ("The Amazing Spider-Man"
-- and "amazing spider-man" share one key). The site computes it; it is only
-- ever used to match a member's own rows with each other.

-- ---------------------------------------------------------------------------
-- The run a member is collecting, per series
-- ---------------------------------------------------------------------------
-- Without a row here, a series' run is taken to be the lowest to the highest
-- issue number the member owns.

create table public.series_runs (
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 120),
  title text not null check (char_length(title) between 1 and 120),
  first_issue integer not null check (first_issue >= 0),
  last_issue integer not null,
  updated_at timestamptz not null default now(),
  primary key (owner_id, title_key),
  check (last_issue >= first_issue and last_issue - first_issue < 2000)
);

alter table public.series_runs enable row level security;

create policy "Members can see their own runs"
  on public.series_runs for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can set their own runs"
  on public.series_runs for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can change their own runs"
  on public.series_runs for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Members can clear their own runs"
  on public.series_runs for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- ---------------------------------------------------------------------------
-- Wishlist
-- ---------------------------------------------------------------------------

create table public.wishlist (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title_key text not null check (char_length(title_key) between 1 and 120),
  title text not null check (char_length(title) between 1 and 120),
  issue text not null check (char_length(issue) between 1 and 12),
  publisher text check (char_length(publisher) <= 60),
  note text check (char_length(note) <= 280),
  max_cents integer check (max_cents > 0),
  created_at timestamptz not null default now(),
  unique (owner_id, title_key, issue)
);

alter table public.wishlist enable row level security;

create policy "Members can see their own wishlist"
  on public.wishlist for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can add to their own wishlist"
  on public.wishlist for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can change their own wishlist"
  on public.wishlist for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Members can remove from their own wishlist"
  on public.wishlist for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.series_runs, public.wishlist from anon;
