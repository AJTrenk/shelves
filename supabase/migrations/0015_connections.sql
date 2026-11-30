-- Longbox: connections between members.
--
-- One member asks another to connect; when the other accepts, each can see
-- the books in the other's collection. Nothing is shown without that yes.
-- What a member paid, their own values and their wishlist stay private even
-- from connections.

create table public.connections (
  requester_id uuid not null references public.profiles on delete cascade,
  addressee_id uuid not null references public.profiles on delete cascade,
  created_at timestamptz not null default now(),
  -- Null while the request is waiting for an answer.
  accepted_at timestamptz,
  primary key (requester_id, addressee_id),
  check (requester_id <> addressee_id)
);

-- One connection per pair of members, whoever asked first.
create unique index connections_one_per_pair
  on public.connections (least(requester_id, addressee_id), greatest(requester_id, addressee_id));
create index connections_addressee on public.connections (addressee_id);

alter table public.connections enable row level security;

create policy "Members can see their own connections"
  on public.connections for select to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

-- A request is always made in the asker's own name, and starts unanswered.
create policy "Members can ask to connect"
  on public.connections for insert to authenticated
  with check ((select auth.uid()) = requester_id and accepted_at is null);

-- Only the member who was asked can accept.
create policy "Members can accept requests sent to them"
  on public.connections for update to authenticated
  using ((select auth.uid()) = addressee_id)
  with check ((select auth.uid()) = addressee_id);

-- Either side can turn a request down, take one back, or end a connection.
create policy "Members can end their own connections"
  on public.connections for delete to authenticated
  using ((select auth.uid()) in (requester_id, addressee_id));

revoke all on public.connections from anon, authenticated;
grant select, delete on public.connections to authenticated;
grant insert (requester_id, addressee_id) on public.connections to authenticated;
grant update (accepted_at) on public.connections to authenticated;

-- Whether the member asking is connected, with a yes on both sides, to p_other.
create function public.is_connected(p_other uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.connections c
    where c.accepted_at is not null
      and ((c.requester_id = (select auth.uid()) and c.addressee_id = p_other)
        or (c.addressee_id = (select auth.uid()) and c.requester_id = p_other))
  );
$$;

revoke execute on function public.is_connected(uuid) from public, anon;
grant execute on function public.is_connected(uuid) to authenticated;

-- What a connection can see of a member's collection: the books, their
-- grades, and an asking price where the book is for sale. No purchase price,
-- no private value, no purchase date, no note. Like `listings`, the view runs
-- with its owner's rights on purpose, because the books table itself is
-- closed to everyone but the owner.
create view public.connection_books as
  select
    b.id,
    b.owner_id,
    p.handle as owner,
    b.title,
    b.issue,
    b.publisher,
    b.year,
    b.variant,
    b.signature,
    b.signed_by,
    b.remarked,
    b.remark_by,
    b.grade,
    b.grade_source,
    case when b.for_sale then b.ask_cents end as ask_cents,
    b.for_trade,
    b.photo_front,
    b.cover_price_cents,
    b.created_at
  from public.books b
  join public.profiles p on p.id = b.owner_id
  where public.is_connected(b.owner_id);

revoke all on public.connection_books from public, anon, authenticated;
grant select on public.connection_books to authenticated;
