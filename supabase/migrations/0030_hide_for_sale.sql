-- A member can hide the books they have listed for sale from their own
-- collection page. Kept with how they last arranged the page.
alter table public.member_details
  add column shelf_hide_sale boolean not null default false;
