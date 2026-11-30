-- Longbox: remembering which covers have been checked for a price.
--
-- An admin can have the site read the cover price off the photos of books
-- that do not have one yet. Many covers do not print a price that can be
-- read, so each book is marked once it has been looked at, and is not looked
-- at (and paid for) again.

alter table public.books
  add column cover_price_checked_at timestamptz;
