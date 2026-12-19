-- A member's own rating of a comic, made by ranking it against the others
-- they have rated. First they say whether they liked it, thought it was fine,
-- or did not like it (tier 1, 2, 3); then where it sits among the comics in
-- that tier (rank, lower is better). The score out of 10 is worked out from
-- the order, so it is not stored.
--
-- A rating is of the comic, not of one copy, and belongs to the member alone:
-- no other member can read it. It stays when the book leaves the collection.

create table public.comic_ratings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- The copy it was rated from, while the member still has it.
  book_id uuid references public.books (id) on delete set null,
  -- The comic as that book names it, kept so the rating outlives the book.
  title text not null check (char_length(title) between 1 and 120),
  issue text not null check (char_length(issue) between 1 and 12),
  title_key text not null,
  issue_key text not null,
  tier smallint not null check (tier in (1, 2, 3)),
  rank double precision not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index comic_ratings_owner on public.comic_ratings (owner_id, tier, rank);
create unique index comic_ratings_book on public.comic_ratings (book_id) where book_id is not null;

alter table public.comic_ratings enable row level security;

create policy "Members can see their own ratings"
  on public.comic_ratings for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can rate their own books"
  on public.comic_ratings for insert to authenticated
  with check (
    (select auth.uid()) = owner_id
    and (book_id is null or exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())))
  );

create policy "Members can change their own ratings"
  on public.comic_ratings for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check (
    (select auth.uid()) = owner_id
    and (book_id is null or exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())))
  );

create policy "Members can remove their own ratings"
  on public.comic_ratings for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.comic_ratings from anon;

-- When a book is renamed or renumbered (by its owner, by Longbox filing it in
-- the right run, or by an admin), its rating follows, so the rating always
-- names the comic the way the collection does.
create function public.rating_follows_book() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.comic_ratings
     set title = new.title, issue = new.issue, title_key = coalesce(new.title_key, title_key), issue_key = coalesce(new.issue_key, issue_key)
   where book_id = new.id;
  return null;
end $$;

revoke execute on function public.rating_follows_book() from public, anon, authenticated;

create trigger books_rating_follows
  after update of title, issue, title_key, issue_key on public.books
  for each row
  when (old.title is distinct from new.title or old.issue is distinct from new.issue
     or old.title_key is distinct from new.title_key or old.issue_key is distinct from new.issue_key)
  execute function public.rating_follows_book();
