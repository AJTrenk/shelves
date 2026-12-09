-- Longbox: filling a book's year and cover price from the catalog.
--
-- Once a member's series is matched to the catalog, Longbox can look up each
-- issue's cover date and cover price in the Grand Comics Database and fill
-- them in where the member left them blank. What it learns about an issue is
-- kept here, so the next member with that issue costs no request.

-- Which catalog issue each issue number of a series is: {"1": 2809980, ...}.
alter table public.catalog_series
  add column issue_ids jsonb;

create table public.catalog_issues (
  gcd_issue_id integer primary key,
  series_id integer not null,
  issue_key text not null,
  -- The year on the cover, and the cover price in US cents, where the catalog has them.
  year integer,
  cover_price_cents integer,
  on_sale date,
  fetched_at timestamptz not null default now()
);
create index catalog_issues_series_idx on public.catalog_issues (series_id, issue_key);

alter table public.catalog_issues enable row level security;
revoke all on public.catalog_issues from anon, authenticated;

-- When a book was last checked against the catalog, so each is looked up once.
alter table public.books
  add column catalog_checked_at timestamptz;
