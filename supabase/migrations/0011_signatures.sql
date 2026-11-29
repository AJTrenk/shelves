-- Longbox: signed books and artist remarks.
--
-- A member can record that a book is signed, who signed it, and whether the
-- signature is certified (a grading company witnessed or verified it, as on a
-- CGC Signature Series or CBCS Verified label) or not certified. Separately,
-- a book can carry a remark: a sketch an artist drew on it.
--
-- Signed and remarked books sell for different money than a plain copy, so,
-- like variant covers, their prices are kept out of the combined figures.

create type public.signature_kind as enum ('certified', 'uncertified');

alter table public.books
  add column signature public.signature_kind,          -- null: not signed
  add column signed_by text check (signed_by is null or char_length(signed_by) between 1 and 120),
  add column remarked boolean not null default false,
  add column remark_by text check (remark_by is null or char_length(remark_by) between 1 and 120),
  add constraint books_signer_needs_signature check (signed_by is null or signature is not null),
  add constraint books_remark_artist_needs_remark check (remark_by is null or remarked);

-- Whether a copy is something other than a plain regular cover. The `variant`
-- mark on a price point now means this: a variant, signed or remarked copy.
create function public.book_is_special(p_variant text, p_signature public.signature_kind, p_remarked boolean)
returns boolean
language sql
immutable
set search_path = ''
as $$ select p_variant is not null or p_signature is not null or coalesce(p_remarked, false) $$;

-- The price functions from 0007, now treating signed and remarked copies the
-- way they treat variants.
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
    values (new.owner_id, new.id, 'paid', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.paid_cents, new.bought_on, public.book_is_special(new.variant, new.signature, new.remarked))
    on conflict (book_id, kind) do update set
      title_key = excluded.title_key, issue_key = excluded.issue_key, catalog_series_id = excluded.catalog_series_id,
      grade = excluded.grade, grade_source = excluded.grade_source, variant = excluded.variant, cents = excluded.cents,
      happened_on = excluded.happened_on, recorded_at = now();
  else
    delete from public.price_points where book_id = new.id and kind = 'paid';
  end if;

  if new.for_sale and new.ask_cents is not null then
    insert into public.price_points (member_id, book_id, kind, title_key, issue_key, catalog_series_id, grade, grade_source, cents, happened_on, variant)
    values (new.owner_id, new.id, 'asking', new.title_key, new.issue_key, v_catalog, new.grade, new.grade_source, new.ask_cents, current_date, public.book_is_special(new.variant, new.signature, new.remarked))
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
  select b.owner_id, b.id, 'paid', b.title_key, b.issue_key, r.catalog_series_id, b.grade, b.grade_source, b.paid_cents, b.bought_on, public.book_is_special(b.variant, b.signature, b.remarked)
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
    values (b.owner_id, b.id, 'sold', b.title_key, b.issue_key, v_catalog, b.grade, b.grade_source, p_cents, coalesce(p_on, current_date), public.book_is_special(b.variant, b.signature, b.remarked))
    on conflict (book_id, kind) do update set cents = excluded.cents, happened_on = excluded.happened_on, recorded_at = now();
  end if;
  perform set_config('longbox.selling', '1', true);
  delete from public.books where id = b.id;
  perform set_config('longbox.selling', '', true);
  return query select b.photo_front, b.photo_back, b.photo_spine;
end;
$$;

-- Listings show a signature or remark on the book on offer.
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
    b.variant,
    b.signature,
    b.signed_by,
    b.remarked,
    b.remark_by
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where b.for_sale or b.for_trade;

-- The admin book list from 0010, with the signature and remark. The search
-- also looks in who signed and who drew the remark.
drop function public.admin_books(text, uuid, integer, integer);

create function public.admin_books(p_search text, p_owner uuid, p_limit integer, p_offset integer)
returns table (
  id uuid, owner_id uuid, handle text,
  title text, issue text, publisher text, year smallint, variant text,
  grade numeric, grade_source public.grade_source,
  for_sale boolean, ask_cents integer, for_trade boolean,
  photo_front text, created_at timestamptz, total bigint,
  signature public.signature_kind, signed_by text, remarked boolean, remark_by text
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
    b.signature, b.signed_by, b.remarked, b.remark_by
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where (p_owner is null or b.owner_id = p_owner)
    and (coalesce(btrim(p_search), '') = ''
         or position(lower(btrim(p_search)) in lower(b.title || ' #' || b.issue || ' ' || coalesce(b.publisher, '') || ' ' || p.handle || ' ' || coalesce(b.signed_by, '') || ' ' || coalesce(b.remark_by, ''))) > 0)
  order by b.created_at desc, b.id
  limit least(greatest(coalesce(p_limit, 100), 1), 500)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke execute on function public.admin_books(text, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_books(text, uuid, integer, integer) to service_role;
