-- Longbox: fuller accounts, and the three plans.
--
-- Sign-up now takes a name and phone number as well as the email, member name
-- and password. Name and phone are private: only the member reads them, so
-- they live apart from profiles, which other members can see the handle of.
--
-- Each member is on a plan: free, pro or business. The plan sets how many AI
-- grades and cover reads they get a month. Members can see their plan but
-- cannot change it; only the server can (and, later, the payment system).

create table public.member_details (
  id uuid primary key references public.profiles on delete cascade,
  full_name text check (full_name is null or char_length(full_name) between 1 and 80),
  -- International format: a plus sign, then 8 to 15 digits.
  phone text check (phone is null or phone ~ '^\+[0-9]{8,15}$'),
  updated_at timestamptz not null default now()
);

alter table public.member_details enable row level security;

create policy "Members can see their own details"
  on public.member_details for select to authenticated
  using ((select auth.uid()) = id);

create policy "Members can add their own details"
  on public.member_details for insert to authenticated
  with check ((select auth.uid()) = id);

create policy "Members can change their own details"
  on public.member_details for update to authenticated
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);

revoke all on public.member_details from anon;
revoke delete on public.member_details from authenticated;

insert into public.member_details (id) select id from public.profiles on conflict do nothing;

create type public.plan as enum ('free', 'pro', 'business');

-- No row means the free plan.
create table public.memberships (
  member_id uuid primary key references public.profiles on delete cascade,
  plan public.plan not null default 'free',
  since timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.memberships enable row level security;

create policy "Members can see their own plan"
  on public.memberships for select to authenticated
  using ((select auth.uid()) = member_id);

-- Read-only for members: nobody upgrades themselves.
revoke all on public.memberships from anon;
revoke insert, update, delete, truncate on public.memberships from authenticated;

-- Every new login gets a profile and a details row. The handle asked for at
-- sign-up is used when it is valid and free; otherwise the member gets a
-- generated one. A name or phone that is not in shape is left blank.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handle text := lower(coalesce(new.raw_user_meta_data ->> 'handle', ''));
  v_name text := nullif(left(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), 80), '');
  v_phone text := coalesce(new.raw_user_meta_data ->> 'phone', '');
begin
  if v_handle !~ '^[a-z0-9_]{3,24}$'
     or exists (select 1 from public.profiles where handle = v_handle) then
    v_handle := 'collector_' || substr(replace(new.id::text, '-', ''), 1, 10);
  end if;
  if v_phone !~ '^\+[0-9]{8,15}$' then
    v_phone := null;
  end if;
  insert into public.profiles (id, handle) values (new.id, v_handle);
  insert into public.member_details (id, full_name, phone) values (new.id, v_name, v_phone);
  return new;
end;
$$;

-- What the member asking has used this calendar month, for the Account page.
-- (Members cannot read the cover-read records themselves.)
create function public.my_usage()
returns table (grades_used integer, reads_used integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.ai_grades
      where user_id = (select auth.uid()) and created_at >= date_trunc('month', now())),
    (select count(*)::integer from public.cover_reads
      where user_id = (select auth.uid()) and created_at >= date_trunc('month', now()));
$$;

revoke execute on function public.my_usage() from public, anon;
grant execute on function public.my_usage() to authenticated;
