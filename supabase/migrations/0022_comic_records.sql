-- Longbox: a lasting record of every comic a member has added.
--
-- This is the start of Longbox's own comic database. Each book added to a
-- collection leaves a line here saying which comic it was: title, issue,
-- publisher, year, variant and cover price. The line follows the book while
-- its details are corrected, and stays when the book is sold or removed.
--
-- It records comics, never people: there is no owner, grade, photo, price
-- paid or value here, and once a book is gone nothing ties its line to the
-- member who had it. Only the server can read it.

create table public.comic_records (
  id bigint generated always as identity primary key,
  -- The book the line came from. Not a foreign key: the line outlives the book.
  book_id uuid not null unique,
  title text not null,
  issue text not null,
  title_key text not null,
  issue_key text not null,
  publisher text,
  year integer,
  variant text,
  cover_price_cents integer,
  added_at timestamptz not null default now(),
  -- When the book left its collection; null while a member still has it.
  removed_at timestamptz
);
create index comic_records_comic_idx on public.comic_records (title_key, issue_key);

alter table public.comic_records enable row level security;
revoke all on public.comic_records from anon, authenticated;

create function public.record_comic()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    update public.comic_records set removed_at = now() where book_id = old.id;
    return old;
  end if;
  insert into public.comic_records (book_id, title, issue, title_key, issue_key, publisher, year, variant, cover_price_cents, added_at)
  values (new.id, new.title, new.issue, coalesce(new.title_key, lower(new.title)), coalesce(new.issue_key, lower(new.issue)),
          new.publisher, new.year, new.variant, new.cover_price_cents, coalesce(new.created_at, now()))
  on conflict (book_id) do update
    set title = excluded.title, issue = excluded.issue, title_key = excluded.title_key, issue_key = excluded.issue_key,
        publisher = excluded.publisher, year = excluded.year, variant = excluded.variant, cover_price_cents = excluded.cover_price_cents;
  return new;
end;
$$;
revoke all on function public.record_comic() from public, anon, authenticated;

create trigger books_record_comic
  after insert or delete or update of title, issue, title_key, issue_key, publisher, year, variant, cover_price_cents
  on public.books
  for each row execute function public.record_comic();

-- Every book in a collection today.
insert into public.comic_records (book_id, title, issue, title_key, issue_key, publisher, year, variant, cover_price_cents, added_at)
select b.id, b.title, b.issue, coalesce(b.title_key, lower(b.title)), coalesce(b.issue_key, lower(b.issue)),
       b.publisher, b.year, b.variant, b.cover_price_cents, coalesce(b.created_at, now())
from public.books b
on conflict (book_id) do nothing;

-- The comics Longbox knows, one line per title, issue and variant, for the
-- admin dashboard: how many copies were ever added and how many are still in
-- a collection. Where members disagree on a detail, the most recent wins.
create function public.admin_comic_list(p_search text default '', p_limit integer default 100, p_offset integer default 0)
returns table (
  title text, issue text, publisher text, year integer, variant text, cover_price_cents integer,
  ever_added bigint, in_collections bigint, first_added timestamptz, total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with comics as (
    select
      r.title_key, r.issue_key, coalesce(lower(r.variant), '') as variant_key,
      (array_agg(r.title order by r.added_at desc))[1] as title,
      (array_agg(r.issue order by r.added_at desc))[1] as issue,
      (array_agg(r.publisher order by r.added_at desc) filter (where r.publisher is not null))[1] as publisher,
      (array_agg(r.year order by r.added_at desc) filter (where r.year is not null))[1] as year,
      (array_agg(r.variant order by r.added_at desc) filter (where r.variant is not null))[1] as variant,
      (array_agg(r.cover_price_cents order by r.added_at desc) filter (where r.cover_price_cents is not null))[1] as cover_price_cents,
      count(*) as ever_added,
      count(*) filter (where r.removed_at is null) as in_collections,
      min(r.added_at) as first_added
    from public.comic_records r
    group by 1, 2, 3
  )
  select c.title, c.issue, c.publisher, c.year, c.variant, c.cover_price_cents, c.ever_added, c.in_collections, c.first_added, count(*) over () as total
  from comics c
  where coalesce(btrim(p_search), '') = ''
     or c.title ilike '%' || replace(replace(btrim(p_search), '%', ''), '_', '') || '%'
     or c.publisher ilike '%' || replace(replace(btrim(p_search), '%', ''), '_', '') || '%'
  order by c.title_key, (case when c.issue_key ~ '^[0-9]+$' then c.issue_key::numeric end) nulls last, c.issue_key, c.variant_key
  limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0);
$$;
revoke all on function public.admin_comic_list(text, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_comic_list(text, integer, integer) to service_role;
