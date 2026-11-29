-- Longbox: reading a cover without grading it.
--
-- "Read the cover" sends the front cover photo to a small, cheap Claude model
-- and gets back the title, issue, publisher, year and any variant marking. It
-- does not use one of the member's AI grades. Each read is recorded so one
-- member cannot run up the bill: there is a generous monthly limit.

create table public.cover_reads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles on delete cascade,
  model text,
  input_tokens integer,
  output_tokens integer,
  created_at timestamptz not null default now()
);

create index cover_reads_user_month on public.cover_reads (user_id, created_at);

-- Only the server touches this table.
alter table public.cover_reads enable row level security;
revoke all on public.cover_reads from anon, authenticated;

-- Takes one read from this month's limit. Returns the new row's id, or null
-- when the limit is reached. The lock stops parallel requests slipping past.
create function public.claim_cover_read(p_user uuid, p_limit integer)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('cover:' || p_user::text, 0));
  if (select count(*) from public.cover_reads
      where user_id = p_user and created_at >= date_trunc('month', now())) >= p_limit then
    return null;
  end if;
  insert into public.cover_reads (user_id) values (p_user) returning id into v_id;
  return v_id;
end;
$$;

-- What each AI grade cost, so the real price per grade can be checked.
alter table public.ai_grades
  add column input_tokens integer,
  add column output_tokens integer;

revoke execute on function public.claim_cover_read(uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_cover_read(uuid, integer) to service_role;
