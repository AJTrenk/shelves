-- Longbox: the admin dashboard.
--
-- A few accounts (the owner's) can open /admin and see every member and every
-- book. Who is an admin is kept here. Members cannot read or change this
-- table, and nothing on the site can add to it: an admin is added by hand in
-- the database.
--
-- The dashboard's figures come from the three functions below. Only the
-- server may call them; the site checks the caller is an admin first.

create table public.admins (
  member_id uuid primary key references public.profiles on delete cascade,
  added_at timestamptz not null default now()
);

alter table public.admins enable row level security;
revoke all on public.admins from anon, authenticated;

-- Totals for the top of the dashboard. Token counts are for this calendar
-- month, so the site can work out what the AI has cost so far.
create function public.admin_overview()
returns table (
  members integer, members_week integer,
  books integer, books_week integer, listed integer,
  grades_month integer, reads_month integer,
  grade_tokens_in bigint, grade_tokens_out bigint,
  read_tokens_in bigint, read_tokens_out bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*)::integer from public.profiles),
    (select count(*)::integer from public.profiles where created_at >= now() - interval '7 days'),
    (select count(*)::integer from public.books),
    (select count(*)::integer from public.books where created_at >= now() - interval '7 days'),
    (select count(*)::integer from public.books where for_sale or for_trade),
    g.uses, r.uses, g.tokens_in, g.tokens_out, r.tokens_in, r.tokens_out
  from
    (select count(*)::integer uses, coalesce(sum(input_tokens), 0)::bigint tokens_in, coalesce(sum(output_tokens), 0)::bigint tokens_out
       from public.ai_grades where created_at >= date_trunc('month', now())) g,
    (select count(*)::integer uses, coalesce(sum(input_tokens), 0)::bigint tokens_in, coalesce(sum(output_tokens), 0)::bigint tokens_out
       from public.cover_reads where created_at >= date_trunc('month', now())) r;
$$;

-- Every member, newest first, with their private details, plan and activity.
create function public.admin_members()
returns table (
  id uuid, handle text, full_name text, phone text, email text,
  joined timestamptz, confirmed boolean, last_login timestamptz,
  plan public.plan, is_admin boolean,
  books integer, listed integer, grades_month integer, reads_month integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.id, p.handle, d.full_name, d.phone, u.email::text,
    p.created_at, u.email_confirmed_at is not null, u.last_sign_in_at,
    coalesce(m.plan, 'free'::public.plan),
    exists (select 1 from public.admins a where a.member_id = p.id),
    (select count(*)::integer from public.books b where b.owner_id = p.id),
    (select count(*)::integer from public.books b where b.owner_id = p.id and (b.for_sale or b.for_trade)),
    (select count(*)::integer from public.ai_grades g where g.user_id = p.id and g.created_at >= date_trunc('month', now())),
    (select count(*)::integer from public.cover_reads c where c.user_id = p.id and c.created_at >= date_trunc('month', now()))
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.member_details d on d.id = p.id
  left join public.memberships m on m.member_id = p.id
  order by p.created_at desc, p.handle
  limit 2000;
$$;

-- Books across every collection, newest first. The search looks in the title,
-- issue, publisher and the owner's username. `total` is how many books match
-- in all, so the page can say "showing 1 to 100 of 2,340".
--
-- What a member paid and their own value estimate are left out on purpose:
-- members are told nobody is shown what they paid.
create function public.admin_books(p_search text, p_owner uuid, p_limit integer, p_offset integer)
returns table (
  id uuid, owner_id uuid, handle text,
  title text, issue text, publisher text, year smallint, variant text,
  grade numeric, grade_source public.grade_source,
  for_sale boolean, ask_cents integer, for_trade boolean,
  photo_front text, created_at timestamptz, total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    b.id, b.owner_id, p.handle,
    b.title, b.issue, b.publisher, b.year, b.variant,
    b.grade, b.grade_source,
    b.for_sale, b.ask_cents, b.for_trade,
    b.photo_front, b.created_at, count(*) over ()
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where (p_owner is null or b.owner_id = p_owner)
    and (coalesce(btrim(p_search), '') = ''
         or position(lower(btrim(p_search)) in lower(b.title || ' #' || b.issue || ' ' || coalesce(b.publisher, '') || ' ' || p.handle)) > 0)
  order by b.created_at desc, b.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.admin_overview() from public, anon, authenticated;
revoke execute on function public.admin_members() from public, anon, authenticated;
revoke execute on function public.admin_books(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_overview() to service_role;
grant execute on function public.admin_members() to service_role;
grant execute on function public.admin_books(text, uuid, integer, integer) to service_role;
