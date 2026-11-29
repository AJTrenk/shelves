-- Longbox: a shared comic catalog.
--
-- Series are looked up in the Grand Comics Database (comics.org, data under
-- CC BY-SA 4.0) the first time any member needs them, then kept here for
-- everyone. Members can read the catalog. Only the site's server (with the
-- secret key) can write to it, so a member cannot put made-up series in it.
-- The catalog records comics, never who owns them.

create table public.catalog_publishers (
  id integer primary key,             -- Grand Comics Database publisher id
  name text not null,
  fetched_at timestamptz not null default now()
);

create table public.catalog_series (
  id integer primary key,             -- Grand Comics Database series id
  name text not null,
  name_key text not null,             -- plain form of the name, for matching
  publisher_id integer,
  publisher text,                     -- the publisher's name, once it has been looked up
  country text,
  language text,
  year_began smallint,
  year_ended smallint,                -- null while the series is still running
  format text,
  issues jsonb not null default '[]', -- issue numbers in order, variants folded together
  issue_count integer not null default 0,
  fetched_at timestamptz not null default now()
);

create index catalog_series_name_key on public.catalog_series (name_key);

-- Which catalog series answered a search, so the same search is not sent to
-- the Grand Comics Database twice.
create table public.catalog_searches (
  query_key text primary key,
  series_ids integer[] not null,
  total integer not null,
  fetched_at timestamptz not null default now()
);

alter table public.catalog_publishers enable row level security;
alter table public.catalog_series enable row level security;
alter table public.catalog_searches enable row level security;

create policy "Members can read publishers"
  on public.catalog_publishers for select to authenticated using (true);

create policy "Members can read the catalog"
  on public.catalog_series for select to authenticated using (true);

revoke all on public.catalog_publishers, public.catalog_series, public.catalog_searches from anon, authenticated;
grant select on public.catalog_publishers, public.catalog_series to authenticated;

-- A member's series can now be matched to a catalog series. When it is, the
-- run is every issue the catalog lists, optionally narrowed to a first and
-- last issue. So a run needs a catalog match, a first and last issue, or both.
alter table public.series_runs
  alter column first_issue drop not null,
  alter column last_issue drop not null,
  add column catalog_series_id integer references public.catalog_series,
  add constraint series_runs_range_is_whole check ((first_issue is null) = (last_issue is null)),
  add constraint series_runs_has_something check (catalog_series_id is not null or first_issue is not null);
