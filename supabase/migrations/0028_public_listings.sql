-- Longbox: the Marketplace can be seen without logging in.
--
-- This migration only adds.
--
-- `listings` already holds only what a member chose to show: books they
-- listed for sale or trade, with the photo, grade, asking price and their
-- username. Until now only logged-in members could read it. Visitors and
-- search engines may read it too. What a member paid, their values, their
-- collection and their wishlist are not in it and stay private.

grant select on public.listings to anon;
