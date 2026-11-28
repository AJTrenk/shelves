-- Shelves: first database setup.
-- Run once in the Supabase SQL editor (or with `supabase db push`).

-- ---------------------------------------------------------------------------
-- Members
-- ---------------------------------------------------------------------------

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Members can see member handles"
  on public.profiles for select to authenticated
  using (true);

create policy "Members can change their own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

-- Every new login gets a profile. The handle asked for at sign-up is used when
-- it is valid and free; otherwise the member gets a generated one.
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
begin
  if v_handle !~ '^[a-z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where handle = v_handle) then
    v_handle := 'collector_' || substr(replace(new.id::text, '-', ''), 1, 10);
  end if;
  insert into public.profiles (id, handle) values (new.id, v_handle);
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Lets the sign-up form say "that handle is taken" before creating the login.
create function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not exists (select 1 from public.profiles where handle = lower(p_handle));
$$;

-- ---------------------------------------------------------------------------
-- AI grade estimates
-- ---------------------------------------------------------------------------
-- Rows are written only by the site's server (with the secret key), so a
-- member cannot invent an "AI estimate". One row per request to Claude; the
-- rows in the current month are the member's used allowance.

create table public.ai_grades (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  grade numeric(3,1),           -- null while the request runs, or if no grade was possible
  grade_low numeric(3,1),
  grade_high numeric(3,1),
  defects jsonb not null default '[]',
  summary text,
  photo_notes text,
  model text,
  created_at timestamptz not null default now()
);

create index ai_grades_user_month on public.ai_grades (user_id, created_at);

alter table public.ai_grades enable row level security;

create policy "Members can see their own AI grades"
  on public.ai_grades for select to authenticated
  using ((select auth.uid()) = user_id);

-- Takes one grade from this month's allowance. Returns the new row's id, or
-- null when the allowance is used up. The lock stops parallel requests from
-- slipping past the limit.
create function public.claim_ai_grade(p_user uuid, p_limit integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(p_user::text, 0));
  if (select count(*) from public.ai_grades
      where user_id = p_user and created_at >= date_trunc('month', now())) >= p_limit then
    return null;
  end if;
  insert into public.ai_grades (user_id) values (p_user) returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Books
-- ---------------------------------------------------------------------------

create type public.grade_source as enum ('ai', 'owner', 'certified');

create table public.books (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles on delete cascade,
  title text not null check (char_length(title) between 1 and 120),
  issue text not null check (char_length(issue) between 1 and 12),
  publisher text check (char_length(publisher) <= 60),
  year smallint check (year between 1900 and 2100),
  note text check (char_length(note) <= 280),
  grade numeric(3,1) not null check (grade in (
    10, 9.9, 9.8, 9.6, 9.4, 9.2, 9.0, 8.5, 8.0, 7.5, 7.0, 6.5, 6.0,
    5.5, 5.0, 4.5, 4.0, 3.5, 3.0, 2.5, 2.0, 1.8, 1.5, 1.0, 0.5)),
  grade_source public.grade_source not null,
  grade_low numeric(3,1),
  grade_high numeric(3,1),
  defects jsonb not null default '[]',
  ai_grade_id uuid unique references public.ai_grades on delete set null,
  value_cents integer not null default 0 check (value_cents >= 0),
  paid_cents integer not null default 0 check (paid_cents >= 0),
  for_sale boolean not null default false,
  ask_cents integer check (ask_cents > 0),
  for_trade boolean not null default false,
  photo_front text,
  photo_back text,
  photo_spine text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (not for_sale or ask_cents is not null)
);

create index books_owner on public.books (owner_id, created_at desc);
create index books_listed on public.books (updated_at desc) where for_sale or for_trade;

alter table public.books enable row level security;

-- A member sees and changes only their own books. Other members see listed
-- books through the `listings` view below, which leaves out private columns.
create policy "Members can see their own books"
  on public.books for select to authenticated
  using ((select auth.uid()) = owner_id);

create policy "Members can add books to their own shelf"
  on public.books for insert to authenticated
  with check ((select auth.uid()) = owner_id);

create policy "Members can change their own books"
  on public.books for update to authenticated
  using ((select auth.uid()) = owner_id)
  with check ((select auth.uid()) = owner_id);

create policy "Members can remove their own books"
  on public.books for delete to authenticated
  using ((select auth.uid()) = owner_id);

-- Keeps the grade label honest. A book marked "AI estimate" takes its grade,
-- range and defects from the member's own ai_grades row, never from what the
-- browser sent.
create function public.books_apply_grade()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.ai_grades;
begin
  if new.ai_grade_id is not null then
    select * into g from public.ai_grades
      where id = new.ai_grade_id and user_id = new.owner_id and grade is not null;
    if not found then
      raise exception 'That AI estimate does not belong to this member';
    end if;
    new.defects := g.defects;
  else
    if new.grade_source = 'ai' then
      raise exception 'An AI grade has to come from a Shelves AI estimate';
    end if;
    new.defects := '[]';
  end if;

  if new.grade_source = 'ai' then
    new.grade := g.grade;
    new.grade_low := g.grade_low;
    new.grade_high := g.grade_high;
  else
    new.grade_low := null;
    new.grade_high := null;
  end if;

  if not new.for_sale then
    new.ask_cents := null;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger books_apply_grade
  before insert or update on public.books
  for each row execute function public.books_apply_grade();

-- What other members can see of a listed book: no purchase price, no private
-- value estimate. The view runs with its owner's rights on purpose, because
-- the books table itself is closed to everyone but the owner.
create view public.listings as
  select
    b.id,
    b.owner_id,
    p.handle as seller,
    b.title,
    b.issue,
    b.publisher,
    b.year,
    b.note,
    b.grade,
    b.grade_source,
    b.grade_low,
    b.grade_high,
    case when b.for_sale then b.ask_cents end as ask_cents,
    b.for_trade,
    b.photo_front,
    b.updated_at
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where b.for_sale or b.for_trade;

-- ---------------------------------------------------------------------------
-- Who may call what
-- ---------------------------------------------------------------------------

revoke all on public.listings from public, anon, authenticated;
grant select on public.listings to authenticated;

revoke all on public.ai_grades from anon, authenticated;
grant select on public.ai_grades to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.books_apply_grade() from public, anon, authenticated;
revoke execute on function public.claim_ai_grade(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_ai_grade(uuid, integer) to service_role;
grant execute on function public.handle_available(text) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Photos
-- ---------------------------------------------------------------------------
-- Public bucket: anyone with a photo's address can view it (listings need
-- that), but a member can only add or remove files in their own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('book-photos', 'book-photos', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "Members can add photos to their own folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "Members can remove their own photos"
  on storage.objects for delete to authenticated
  using (bucket_id = 'book-photos' and (storage.foldername(name))[1] = (select auth.uid())::text);
