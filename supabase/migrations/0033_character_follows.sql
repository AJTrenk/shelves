-- Characters a member follows. Longbox tells them, on their dashboard, when a
-- new series with that character is on the release calendar.
--
-- A follow is the member's own: nobody else can read it.

create table public.character_follows (
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  -- The name as shown ("Spider-Man") and its plain form ("spider man"), which keeps one follow per character.
  character text not null check (char_length(character) between 1 and 40),
  character_key text not null check (char_length(character_key) between 1 and 60),
  created_at timestamptz not null default now(),
  primary key (owner_id, character_key)
);

alter table public.character_follows enable row level security;

create policy "Members can see the characters they follow"
  on public.character_follows for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can follow characters as themselves"
  on public.character_follows for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can stop following characters"
  on public.character_follows for delete to authenticated
  using ((select auth.uid()) = owner_id);

revoke all on public.character_follows from anon, authenticated;
grant select, insert, delete on public.character_follows to authenticated;

-- The new series a member has already been told about and dismissed, so each is announced once.
alter table public.member_details add column character_seen text[] not null default '{}';
