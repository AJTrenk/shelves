-- Longbox: PriceCharting figures as a reference for the admin.
--
-- This migration only adds.
--
-- PriceCharting licenses its data for internal use only. So what Longbox
-- fetches from it is kept here, apart from everything members can reach:
-- no member can read this table, nothing in it is copied into a book or
-- into the Longbox recommended price, and the admin types that price in
-- by hand as before. One row per issue (title, issue number and year), so
-- two members with the same issue cost one look-up. If the PriceCharting
-- subscription ends, the admin page has a button that empties this table.

create table public.price_refs (
  -- title key | issue key | year (0 when the book has no year)
  ref_key text primary key check (char_length(ref_key) between 5 and 160),
  title text not null,
  issue text not null,
  year integer,
  -- found: a confident match. unsure: a match the admin should check. none: nothing matched.
  status text not null check (status in ('found', 'unsure', 'none')),
  product_id text,
  product_name text,
  console_name text,
  -- cents by grade: "raw" for an ungraded copy, then "2.0" to "10.0"
  prices jsonb not null default '{}'::jsonb,
  fetched_at timestamptz not null default now()
);

alter table public.price_refs enable row level security;

-- No policies: members cannot read or write it. Only the server can.
revoke all on public.price_refs from anon, authenticated;

-- The issues still to look up, across every collection: those never looked
-- up, and those looked up more than 30 days ago. Issues with a copy that has
-- no Longbox price come first, then the newest. `waiting` is how many there
-- are in all.
create function public.price_ref_todo(p_limit integer)
returns table (ref_key text, title text, issue text, year integer, waiting bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with issues as (
    select
      coalesce(b.title_key, lower(b.title)) || '|' || coalesce(b.issue_key, lower(b.issue)) || '|' || coalesce(b.year, 0) as ref_key,
      min(b.title) as title,
      min(b.issue) as issue,
      b.year,
      bool_or(lp.book_id is null) as unpriced,
      max(b.created_at) as newest
    from public.books b
    left join public.book_prices lp on lp.book_id = b.id
    group by 1, b.year
  )
  select i.ref_key, i.title, i.issue, i.year, count(*) over ()
  from issues i
  where char_length(i.ref_key) between 5 and 160
    and not exists (
      select 1 from public.price_refs r
      where r.ref_key = i.ref_key and r.fetched_at > now() - interval '30 days'
    )
  order by i.unpriced desc, i.newest desc, i.ref_key
  limit least(greatest(coalesce(p_limit, 6), 1), 50);
$$;

revoke execute on function public.price_ref_todo(integer) from public, anon, authenticated;
grant execute on function public.price_ref_todo(integer) to service_role;
