-- Longbox: the original cover price.
--
-- What the comic sold for when it was new, as printed on its cover (25 cents,
-- $1.00, $3.99). "Read the cover" and the AI grade fill it in from the photo
-- when they can read it; the member can type or correct it. It is a fact about
-- the issue, not about what the member paid, so it is not private.

alter table public.books
  add column cover_price_cents integer check (cover_price_cents is null or cover_price_cents between 1 and 100000);
