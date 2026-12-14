-- Longbox: a stock cover for a book with no photo.
--
-- When a member adds a book without a picture, Longbox shows the cover scan
-- the Grand Comics Database holds for that issue, marked as a stock cover.
-- It is the same catalog lookup that fills in the year and cover price, so it
-- costs no extra request. The picture stays on the catalog's server; Longbox
-- keeps only its address. A member's own photo always comes first.

alter table public.catalog_issues
  add column cover_url text,
  -- False on rows saved before covers were kept, so those are asked for once more.
  add column cover_seen boolean not null default false;

-- Only an address on the catalog's own picture server can be stored, so a
-- member cannot point this at a picture of their choosing.
alter table public.books
  add column stock_cover text check (stock_cover is null or stock_cover ~ '^https://files[0-9]*\.comics\.org/[A-Za-z0-9_./-]+$');

-- Listings and connections' collections carry the stock cover too. Same
-- columns as before, with the new one added at the end.
create or replace view public.listings as
 select b.id,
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
    case when b.for_sale then b.ask_cents else null::integer end as ask_cents,
    b.for_trade,
    b.photo_front,
    b.updated_at,
    b.variant,
    b.signature,
    b.signed_by,
    b.remarked,
    b.remark_by,
    b.stock_cover
   from public.books b
     join public.profiles p on p.id = b.owner_id
  where b.for_sale or b.for_trade;

create or replace view public.connection_books as
 select b.id,
    b.owner_id,
    p.handle as owner,
    b.title,
    b.issue,
    b.publisher,
    b.year,
    b.variant,
    b.signature,
    b.signed_by,
    b.remarked,
    b.remark_by,
    b.grade,
    b.grade_source,
    case when b.for_sale then b.ask_cents else null::integer end as ask_cents,
    b.for_trade,
    b.photo_front,
    b.cover_price_cents,
    b.created_at,
    b.stock_cover
   from public.books b
     join public.profiles p on p.id = b.owner_id
  where public.is_connected(b.owner_id);

-- Books with no photo are looked up again, this time for their cover.
update public.books set catalog_checked_at = null where photo_front is null and catalog_checked_at is not null;
