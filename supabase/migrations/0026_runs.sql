-- Longbox: telling the runs of one title apart as books are added.
--
-- This migration only adds.
--
-- Marvel prints a legacy number on its covers ("LGY #672"). The gap between it
-- and the issue number is the same for every issue of a run and differs between
-- runs, so it says exactly which run a book is from: issue 2 of the 2024 Iron
-- Man is 672, issue 2 of the 2026 one is 682.

alter table public.books
  -- The legacy number printed on the cover, when there is one.
  add column legacy_number integer check (legacy_number between 1 and 99999),
  -- The year the run this book belongs to began, when the cover scan or the member said.
  add column run_year smallint check (run_year between 1900 and 2100),
  -- Which of 'year', 'cover' and 'stock' Longbox filled in from the catalog. A year
  -- the catalog wrote is not evidence of which run a book is from.
  add column catalog_filled text[] not null default '{}';

-- For a series whose issues carry legacy numbers: legacy number minus issue number.
alter table public.catalog_series
  add column legacy_offset integer;

-- Books whose legacy number the cover scan put in the variant note.
update public.books
set legacy_number = (substring(variant from '(?i)LGY\s*#?\s*([0-9]{2,5})'))::integer
where legacy_number is null and variant ~* 'LGY\s*#?\s*[0-9]{2,5}';

-- Runs already in the catalog whose legacy numbering is known.
update public.catalog_series set legacy_offset = 964 where id = 222176; -- The Amazing Spider-Man, 2025
update public.catalog_series set legacy_offset = 894 where id = 184161; -- The Amazing Spider-Man, 2022
update public.catalog_series set legacy_offset = 680 where id = 232591; -- Iron Man, 2026
update public.catalog_series set legacy_offset = 670 where id = 216906; -- Iron Man, 2024
