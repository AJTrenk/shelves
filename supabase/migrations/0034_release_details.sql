-- What Metron says about one upcoming issue beyond the calendar line: its
-- page there, its cover's address, its price and its variant covers. Fetched
-- the first time a member asks to see an issue's covers and kept here, so the
-- next member costs Metron nothing. Holds nothing about any member.

create table public.release_details (
  issue_id bigint primary key,               -- Metron's number for the issue
  fetched_at timestamptz not null default now(),
  -- { url, image, price, variants: [{ name, price, image }] }
  detail jsonb not null
);

alter table public.release_details enable row level security;

create policy "Members can read release details"
  on public.release_details for select to authenticated
  using (true);

-- Only the server writes it.
revoke all on public.release_details from anon, authenticated;
grant select on public.release_details to authenticated;
