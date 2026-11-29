-- Longbox: its own price data.
--
-- Every time a member records what they paid for a book, puts an asking
-- price on one, or reports what one sold for, Longbox keeps that as a price
-- point. Members never see each other's price points. They see combined
-- figures only (lowest, middle, highest), and only once at least three
-- different members have a price for the same issue. The lowest and highest
-- wait for five members, because with three they would be two members' exact
-- prices.
--
-- What a member paid and what they sold for are used only while the member
-- has price sharing switched on (the default). Asking prices are already
-- public on the marketplace, so they are always kept.

alter table public.profiles
  add column share_prices boolean not null default true;

-- Members can see each other's handles, but not who shares prices.
revoke select on public.profiles from anon, authenticated;
grant select (id, handle, created_at) on public.profiles to authenticated;

-- The site fills in the plain forms of the title and issue (the same ones it
-- uses to group series), so price points for the same issue line up.
alter table public.books
  add column title_key text,
  add column issue_key text,
  add column bought_on date;

-- Existing books: a one-off fill-in. New and edited books get these from the site.
update public.books set
  title_key = left(coalesce(
    nullif(regexp_replace(btrim(regexp_replace(lower(btrim(title)), '[^[:alnum:]]+', ' ', 'g')), '^the ', ''), ''),
    lower(btrim(title))), 120),
  issue_key = left(lower(btrim(split_part(regexp_replace(regexp_replace(btrim(issue), '^#', ''), '(\s*\[[^\]]*\])+\s*$', ''), ' - ', 1))), 12)
where title_key is null;
update public.books set issue_key = (issue_key::numeric)::text where issue_key ~ '^[0-9]+$';

create type public.price_kind as enum ('paid', 'asking', 'sold');

create table public.price_points (
  id uuid primary key default gen_random_uuid(),
  member_id uuid not null references public.profiles on delete cascade,
  book_id uuid not null,              -- kept after the book leaves the collection
  kind public.price_kind not null,
  title_key text not null,
  issue_key text not null,
  catalog_series_id integer references public.catalog_series,
  grade numeric(3,1),                 -- the book's grade at the time, if it had one
  grade_source public.grade_source,
  cents integer not null check (cents > 0),
  happened_on date,                   -- when it was bought, listed or sold, if known
  recorded_at timestamptz not null default now(),
  unique (book_id, kind)              -- one current price of each kind per book
);

create index price_points_issue on public.price_points (title_key, issue_key, kind);

-- No policies: members cannot read or write price points directly.
alter table public.price_points enable row level security;
revoke all on public.price_points from anon, authenticated;

-- Keeps a book's price points in step with the book.
create function public.books_log_prices()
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
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on)
    values (new.owner_id, new.id, 'paid', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.paid_cents, new.bought_on)
    on conflict (book_id, kind) do update set
      title_key = excluded.title_key, issue_key = excluded.issue_key, catalog_series_id = excluded.catalog_series_id,
      grade = excluded.grade, grade_source = excluded.grade_source, cents = excluded.cents,
      happened_on = excluded.happened_on, recorded_at = now();
  else
    delete from public.price_points where book_id = new.id and kind = 'paid';
  end if;

  if new.for_sale and new.ask_cents is not null then
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on)
    values (new.owner_id, new.id, 'asking', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.ask_cents, current_date)
    on conflict (book_id, kind) do update set
      title_key = excluded.title_key, issue_key = excluded.issue_key, catalog_series_id = excluded.catalog_series_id,
      grade = excluded.grade, grade_source = excluded.grade_source,
      -- the date moves only when the asking price does
      happened_on = case when public.price_points.cents = excluded.cents then public.price_points.happened_on else excluded.happened_on end,
      recorded_at = case when public.price_points.cents = excluded.cents then public.price_points.recorded_at else now() end,
      cents = excluded.cents;
  end if;
  return new;
end;
$$;

create trigger books_log_prices
  after insert or update on public.books
  for each row execute function public.books_log_prices();

-- A book removed from a collection (added by mistake, given away) takes its
-- purchase and asking prices with it. A book that leaves through record_sale
-- keeps them: those prices were real.
create function public.books_forget_prices()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('longbox.selling', true), '') <> '1' then
    delete from public.price_points where book_id = old.id and kind in ('paid', 'asking');
  end if;
  return old;
end;
$$;

create trigger books_forget_prices
  after delete on public.books
  for each row execute function public.books_forget_prices();

-- Puts purchase prices into the price data for every sharing member's books
-- (p_member null) or one member's. Used once below and when a member
-- switches sharing back on.
create function public.price_points_fill(p_member uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on)
  select b.owner_id, b.id, 'paid', b.title_key, b.issue_key, r.catalog_series_id, b.grade, b.grade_source, b.paid_cents, b.bought_on
  from public.books b
  join public.profiles p on p.id = b.owner_id and p.share_prices
  left join public.series_runs r on r.owner_id = b.owner_id and r.title_key = b.title_key
  where b.paid_cents > 0 and b.title_key is not null and coalesce(b.issue_key, '') <> ''
    and (p_member is null or b.owner_id = p_member)
  on conflict (book_id, kind) do nothing;
$$;

-- Existing books: purchase prices, and asking prices on books already listed.
select public.price_points_fill(null);
insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on)
select b.owner_id, b.id, 'asking', b.title_key, b.issue_key, r.catalog_series_id, b.grade, b.grade_source, b.ask_cents, current_date
from public.books b
left join public.series_runs r on r.owner_id = b.owner_id and r.title_key = b.title_key
where b.for_sale and b.ask_cents > 0 and b.title_key is not null and coalesce(b.issue_key, '') <> ''
on conflict (book_id, kind) do nothing;

-- Price sharing switched off removes what the member paid and sold for from
-- the price data; switched on puts their purchase prices back. This follows
-- the switch itself, however it gets changed.
create function public.profiles_apply_sharing()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.share_prices then
    perform public.price_points_fill(new.id);
  else
    delete from public.price_points where member_id = new.id and kind in ('paid', 'sold');
  end if;
  return new;
end;
$$;

create trigger profiles_apply_sharing
  after update of share_prices on public.profiles
  for each row when (old.share_prices is distinct from new.share_prices)
  execute function public.profiles_apply_sharing();

-- The switch on the Account page, and where it stands for the member asking.
create function public.price_sharing()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select share_prices from public.profiles where id = (select auth.uid());
$$;

create function public.set_price_sharing(p_share boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.profiles set share_prices = p_share where id = (select auth.uid());
$$;

-- A member sold one of their books. Records the sale price (if they share
-- prices) and takes the book out of their collection. Returns the book's
-- photo paths so the site can delete the files.
create function public.record_sale(p_book uuid, p_cents integer, p_on date)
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
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on)
    values (b.owner_id, b.id, 'sold', b.title_key, b.issue_key, v_catalog, b.grade, b.grade_source, p_cents, coalesce(p_on, current_date))
    on conflict (book_id, kind) do update set cents = excluded.cents, happened_on = excluded.happened_on, recorded_at = now();
  end if;
  perform set_config('longbox.selling', '1', true);
  delete from public.books where id = b.id;
  perform set_config('longbox.selling', '', true);
  return query select b.photo_front, b.photo_back, b.photo_spine;
end;
$$;

-- The combined figures a member may see for one issue: one row per kind of
-- price, and only when at least three different members stand behind it.
-- The lowest and highest are left out until five do.
create function public.price_summary(p_title_key text, p_issue_key text)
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
  where p.title_key = p_title_key and p.issue_key = p_issue_key
  group by p.kind
  having count(distinct p.member_id) >= 3
  order by p.kind;
$$;

revoke execute on function public.books_log_prices() from public, anon, authenticated;
revoke execute on function public.books_forget_prices() from public, anon, authenticated;
revoke execute on function public.profiles_apply_sharing() from public, anon, authenticated;
revoke execute on function public.price_points_fill(uuid) from public, anon, authenticated;
revoke execute on function public.set_price_sharing(boolean) from public, anon;
revoke execute on function public.price_sharing() from public, anon;
revoke execute on function public.record_sale(uuid, integer, date) from public, anon;
revoke execute on function public.price_summary(text, text) from public, anon;
grant execute on function public.price_sharing(), public.set_price_sharing(boolean), public.record_sale(uuid, integer, date), public.price_summary(text, text) to authenticated;
