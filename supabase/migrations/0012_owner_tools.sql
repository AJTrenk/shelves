-- Longbox: tools for the owner. Prices on the admin dashboard, unlimited AI
-- for chosen accounts, the Longbox recommended price, and possible duplicates.
--
-- This migration only adds. The dashboard's two lists get new functions
-- (admin_member_list, admin_book_list) with more columns; admin_members and
-- admin_books from 0010 and 0011 are left in place, unused, and can be
-- dropped in a later clean-up.
--
-- The admin lists now carry what each member paid for a book and the value
-- they put on it. The site's wording changed with this: members are told no
-- other member sees those figures, and that Longbox staff can.
--
-- `unlimited_ai` lifts the monthly limits on AI grades and cover reads for
-- one account, whatever its plan. Like the plan itself, members can see it
-- but only the server can set it.

alter table public.memberships
  add column unlimited_ai boolean not null default false;

-- The Longbox recommended price: what Longbox says one copy is worth. For now
-- an admin sets it by hand, copy by copy, on the admin dashboard. It is kept
-- apart from the book itself so a member cannot write their own: the owner of
-- a book can read its price, and only the server can set it.
create table public.book_prices (
  book_id uuid primary key references public.books on delete cascade,
  cents integer not null check (cents > 0),
  set_by uuid references public.profiles on delete set null,
  set_at timestamptz not null default now()
);

alter table public.book_prices enable row level security;

create policy "Members can see the Longbox price of their own books"
  on public.book_prices for select to authenticated
  using (exists (select 1 from public.books b where b.id = book_id and b.owner_id = (select auth.uid())));

-- Read-only for members.
revoke all on public.book_prices from anon, authenticated;
grant select on public.book_prices to authenticated;

-- Every member, newest first, as admin_members in 0010 plus the unlimited mark
-- and what they paid for and value their collection at.
create function public.admin_member_list()
returns table (
  id uuid, handle text, full_name text, phone text, email text,
  joined timestamptz, confirmed boolean, last_login timestamptz,
  plan public.plan, is_admin boolean,
  books integer, listed integer, grades_month integer, reads_month integer,
  unlimited_ai boolean, paid_cents bigint, value_cents bigint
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
    (select count(*)::integer from public.cover_reads c where c.user_id = p.id and c.created_at >= date_trunc('month', now())),
    coalesce(m.unlimited_ai, false),
    (select coalesce(sum(b.paid_cents), 0)::bigint from public.books b where b.owner_id = p.id),
    -- a book with no value set counts for what was paid, as on the member's own collection page
    (select coalesce(sum(case when b.value_cents > 0 then b.value_cents else b.paid_cents end), 0)::bigint from public.books b where b.owner_id = p.id)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.member_details d on d.id = p.id
  left join public.memberships m on m.member_id = p.id
  order by p.created_at desc, p.handle
  limit 2000;
$$;

-- Books across every collection, newest first, for the admin dashboard.
-- `copies` is how many books that member has with the same title, issue and
-- variant: more than one may be a second copy, or the same book entered twice.
-- `p_unpriced` narrows the list to books with no Longbox recommended price,
-- `p_duplicates` to books with more than one such copy.
create function public.admin_book_list(p_search text, p_owner uuid, p_limit integer, p_offset integer, p_unpriced boolean, p_duplicates boolean)
returns table (
  id uuid, owner_id uuid, handle text,
  title text, issue text, publisher text, year smallint, variant text,
  grade numeric, grade_source public.grade_source,
  for_sale boolean, ask_cents integer, for_trade boolean,
  photo_front text, created_at timestamptz, total bigint,
  signature public.signature_kind, signed_by text, remarked boolean, remark_by text,
  paid_cents integer, value_cents integer, bought_on date, longbox_cents integer, copies integer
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
    b.photo_front, b.created_at, count(*) over (),
    b.signature, b.signed_by, b.remarked, b.remark_by,
    b.paid_cents, b.value_cents, b.bought_on, lp.cents, c.copies
  from public.books b
  join public.profiles p on p.id = b.owner_id
  left join public.book_prices lp on lp.book_id = b.id
  cross join lateral (
    select count(*)::integer as copies from public.books x
    where x.owner_id = b.owner_id
      and coalesce(x.title_key, lower(x.title)) = coalesce(b.title_key, lower(b.title))
      and coalesce(x.issue_key, lower(x.issue)) = coalesce(b.issue_key, lower(b.issue))
      and x.variant is not distinct from b.variant
  ) c
  where (p_owner is null or b.owner_id = p_owner)
    and (not coalesce(p_unpriced, false) or lp.book_id is null)
    and (not coalesce(p_duplicates, false) or c.copies > 1)
    and (coalesce(btrim(p_search), '') = ''
         or position(lower(btrim(p_search)) in lower(b.title || ' #' || b.issue || ' ' || coalesce(b.publisher, '') || ' ' || p.handle || ' ' || coalesce(b.signed_by, '') || ' ' || coalesce(b.remark_by, ''))) > 0)
  order by b.created_at desc, b.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.admin_member_list() from public, anon, authenticated;
revoke execute on function public.admin_book_list(text, uuid, integer, integer, boolean, boolean) from public, anon, authenticated;
grant execute on function public.admin_member_list() to service_role;
grant execute on function public.admin_book_list(text, uuid, integer, integer, boolean, boolean) to service_role;
