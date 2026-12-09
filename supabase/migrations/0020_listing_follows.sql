-- Longbox: following a listing.
--
-- A member can follow another member's listing in the Marketplace. Longbox
-- keeps the asking price as it was when they followed, and shows them when it
-- drops, rises or the listing comes down. The title is kept too, so a listing
-- that has gone can still be named. The book is not a foreign key on purpose:
-- when a followed book is sold or removed, the follow stays, and the member is
-- told the listing is gone.

create table public.listing_follows (
  follower_id uuid not null default auth.uid() references public.profiles on delete cascade,
  book_id uuid not null,
  title text not null check (char_length(title) between 1 and 120),
  issue text not null check (char_length(issue) <= 12),
  ask_cents integer check (ask_cents is null or ask_cents >= 0),
  for_trade boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (follower_id, book_id)
);

alter table public.listing_follows enable row level security;

create policy "Members can see the listings they follow"
  on public.listing_follows for select to authenticated
  using ((select auth.uid()) = follower_id);

create policy "Members can follow a listing"
  on public.listing_follows for insert to authenticated
  with check ((select auth.uid()) = follower_id);

create policy "Members can stop following a listing"
  on public.listing_follows for delete to authenticated
  using ((select auth.uid()) = follower_id);

revoke all on public.listing_follows from anon, authenticated;
grant select, insert, delete on public.listing_follows to authenticated;
