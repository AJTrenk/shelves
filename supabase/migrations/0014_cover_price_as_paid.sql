-- Longbox: a book with no purchase price counts for its original cover price.
--
-- Where a member did not say what they paid, the site takes it to be the
-- cover price, when that is known. Nothing is written to the book: paid_cents
-- stays as the member left it, so cover prices never enter the price data,
-- which is built only from prices members typed.
--
-- The site works the figure out as it shows it. This brings the admin member
-- list's totals into line: same function, same columns, new sums.

create or replace function public.admin_member_list()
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
    (select coalesce(sum(case when b.paid_cents > 0 then b.paid_cents else coalesce(b.cover_price_cents, 0) end), 0)::bigint from public.books b where b.owner_id = p.id),
    (select coalesce(sum(case when b.value_cents > 0 then b.value_cents when b.paid_cents > 0 then b.paid_cents else coalesce(b.cover_price_cents, 0) end), 0)::bigint from public.books b where b.owner_id = p.id)
  from public.profiles p
  join auth.users u on u.id = p.id
  left join public.member_details d on d.id = p.id
  left join public.memberships m on m.member_id = p.id
  order by p.created_at desc, p.handle
  limit 2000;
$$;
