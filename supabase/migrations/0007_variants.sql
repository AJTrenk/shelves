-- Longbox: variant covers.
--
-- A member can mark a book as a variant cover and say which one. Variants
-- sell for different money than the regular cover, so their prices are kept
-- apart: the combined figures on a book page count regular covers only.

alter table public.books
  add column variant text check (variant is null or char_length(variant) between 1 and 60);

alter table public.price_points
  add column variant boolean not null default false;

-- The price functions from 0005, now carrying the variant mark.
create or replace function public.books_log_prices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_share boolean;
  v_catalog integer;
begin
  if new.title_key is null or coalesce(new.issue_key, '') = '' then
    return new;
  end if;
  select share_prices into v_share from public.profiles where id = new.owner_id;
  select catalog_series_id into v_catalog from public.series_runs
    where owner_id = new.owner_id and title_key = new.title_key;

  if coalesce(v_share, false) and new.paid_cents > 0 then
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on, variant)
    values (new.owner_id, new.id, 'paid', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.paid_cents, new.bought_on, new.variant is not null)
    on conflict (book_id, kind) do update set
      title_key = excluded.title_key, issue_key = excluded.issue_key, catalog_series_id = excluded.catalog_series_id,
      grade = excluded.grade, grade_source = excluded.grade_source, variant = excluded.variant, cents = excluded.cents,
      happened_on = excluded.happened_on, recorded_at = now();
  else
    delete from public.price_points where book_id = new.id and kind = 'paid';
  end if;

  if new.for_sale and new.ask_cents is not null then
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on, variant)
    values (new.owner_id, new.id, 'asking', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.ask_cents, current_date, new.variant is not null)
    on conflict (book_id, kind) do update set
      title_key = excluded.title_key, issue_key = excluded.issue_key, catalog_series_id = excluded.catalog_series_id,
      grade = excluded.grade, grade_source = excluded.grade_source, variant = excluded.variant,
      -- the date moves only when the asking price does
      happened_on = case when public.price_points.cents = excluded.cents then public.price_points.happened_on else excluded.happened_on end,
      recorded_at = case when public.price_points.cents = excluded.cents then public.price_points.recorded_at else now() end,
      cents = excluded.cents;
  end if;
  return new;
end;
$$;

create or replace function public.price_points_fill(p_member uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on, variant)
  select b.owner_id, b.id, 'paid', b.title_key, b.issue_key, r.catalog_series_id, b.grade, b.grade_source, b.paid_cents, b.bought_on, b.variant is not null
  from public.books b
  join public.profiles p on p.id = b.owner_id and p.share_prices
  left join public.series_runs r on r.owner_id = b.owner_id and r.title_key = b.title_key
  where b.paid_cents > 0 and b.title_key is not null and coalesce(b.issue_key, '') <> ''
    and (p_member is null or b.owner_id = p_member)
  on conflict (book_id, kind) do nothing;
$$;

create or replace function public.record_sale(p_book uuid, p_cents integer, p_on date)
returns table (photo_front text, photo_back text, photo_spine text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  b public.books;
  v_share boolean;
  v_catalog integer;
begin
  select * into b from public.books where id = p_book and owner_id = (select auth.uid());
  if not found then
    raise exception 'That book is not in your collection';
  end if;
  if p_cents is null or p_cents <= 0 then
    raise exception 'A sale needs a price';
  end if;
  select share_prices into v_share from public.profiles where id = b.owner_id;
  if coalesce(v_share, false) and b.title_key is not null and coalesce(b.issue_key, '') <> '' then
    select catalog_series_id into v_catalog from public.series_runs
      where owner_id = b.owner_id and title_key = b.title_key;
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on, variant)
    values (b.owner_id, b.id, 'sold', b.title_key, b.issue_key, v_catalog, b.grade, b.grade_source, p_cents, coalesce(p_on, current_date), b.variant is not null)
    on conflict (book_id, kind) do update set cents = excluded.cents, happened_on = excluded.happened_on, recorded_at = now();
  end if;
  perform set_config('longbox.selling', '1', true);
  delete from public.books where id = b.id;
  perform set_config('longbox.selling', '', true);
  return query select b.photo_front, b.photo_back, b.photo_spine;
end;
$$;

-- Regular covers only.
create or replace function public.price_summary(p_title_key text, p_issue_key text)
returns table (kind public.price_kind, members integer, low_cents integer, mid_cents integer, high_cents integer, low_grade numeric, high_grade numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select
    p.kind,
    count(distinct p.member_id)::integer,
    case when count(distinct p.member_id) >= 5 then min(p.cents) end,
    (percentile_cont(0.5) within group (order by p.cents))::integer,
    case when count(distinct p.member_id) >= 5 then max(p.cents) end,
    min(p.grade),
    max(p.grade)
  from public.price_points p
  where p.title_key = p_title_key and p.issue_key = p_issue_key and not p.variant
  group by p.kind
  having count(distinct p.member_id) >= 3
  order by p.kind;
$$;

-- Listings show which cover is on offer.
create or replace view public.listings as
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
    b.updated_at,
    b.variant
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where b.for_sale or b.for_trade;
