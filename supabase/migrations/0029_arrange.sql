-- Arranging a collection the way the member's boxes are arranged.
--
-- A book can say which box it is kept in and which character or team it is
-- filed under. Both are the member's own words and are seen only by them
-- (and by Longbox staff): neither is in the listings or the connections view.
-- When filed_under is empty the site works the character out from the title.

alter table public.books
  add column box text check (box is null or char_length(box) between 1 and 40),
  add column filed_under text check (filed_under is null or char_length(filed_under) between 1 and 40);

-- How the member last grouped and sorted their collection page, so it opens
-- the same way next time, on any device.
alter table public.member_details
  add column shelf_group text check (shelf_group is null or char_length(shelf_group) <= 20),
  add column shelf_sort text check (shelf_sort is null or char_length(shelf_sort) <= 20);
